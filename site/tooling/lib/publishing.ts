import { AsyncLocalStorage } from 'node:async_hooks';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'yaml';
import {
	projectSourceFilter,
	resolveProject,
	projectIdentity,
	sourceRepository,
	type ResolvedProject
} from './project-config';
import type { ContentLicense } from '../../src/lib/content-license';

interface LicensePolicy {
	notice: ContentLicense;
	include?: string[];
}

export interface PublishPolicy {
	include: string[];
	exclude: string[];
	licenses: LicensePolicy[];
}

function parsePatterns(patterns: unknown, key: string): string[] {
	if (!Array.isArray(patterns)) throw new Error(`${key} must be a list of paths`);
	for (const pattern of patterns) {
		if (
			typeof pattern !== 'string' ||
			!pattern ||
			/[\\\x00-\x1f\x7f{}\[\]()!:#]/.test(pattern) ||
			pattern
				.split('/')
				.some(
					(part: string) => !part || part.startsWith('.') || (part.includes('**') && part !== '**')
				)
		)
			throw new Error(
				`Invalid ${key} pattern: ${JSON.stringify(pattern)}; use relative paths with *, **, or ?`
			);
	}
	return patterns;
}

function parseLicenseText(value: unknown, key: keyof ContentLicense): string {
	if (typeof value !== 'string' || !value.trim())
		throw new Error(`license.${key} must be nonempty text`);
	return value;
}

function parseLicenseUrl(value: unknown, key: 'url' | 'source'): string {
	const url = new URL(parseLicenseText(value, key));
	if (url.protocol !== 'https:' || url.username || url.password)
		throw new Error(`license.${key} must be an HTTPS URL without credentials`);
	return url.href;
}

function parseLicense(value: unknown): LicensePolicy {
	if (!value || typeof value !== 'object' || Array.isArray(value))
		throw new Error('license must be a mapping');
	const fields = value as Record<string, unknown>;
	if (
		Object.keys(fields).some(
			(key) => !['name', 'url', 'attribution', 'source', 'changes', 'include'].includes(key)
		)
	)
		throw new Error('Unknown license field');
	const notice: ContentLicense = {
		name: parseLicenseText(fields.name, 'name'),
		url: parseLicenseUrl(fields.url, 'url'),
		attribution: parseLicenseText(fields.attribution, 'attribution'),
		source: parseLicenseUrl(fields.source, 'source')
	};
	if (Object.hasOwn(fields, 'changes'))
		notice.changes = parseLicenseText(fields.changes, 'changes');
	return Object.hasOwn(fields, 'include')
		? { notice, include: parsePatterns(fields.include, 'license.include') }
		: { notice };
}

function parseLicenses(value: unknown): LicensePolicy[] {
	if (value === undefined) return [];
	return (Array.isArray(value) ? value : [value]).map(parseLicense);
}

export function parsePublishPolicy(source: string): PublishPolicy {
	const document = parseDocument(source, { uniqueKeys: true, merge: false });
	if (document.errors.length || document.warnings.length)
		throw new Error(
			[...document.errors, ...document.warnings].map((error) => error.message).join('\n')
		);
	const value = document.toJS({ maxAliasCount: 0 });
	if (!value || typeof value !== 'object' || Array.isArray(value))
		throw new Error('Expected a mapping with include and optional exclude lists');
	if (Object.keys(value).some((key) => !['include', 'exclude', 'license'].includes(key)))
		throw new Error('Only include, exclude, and license are supported');
	return {
		include: parsePatterns(value.include, 'include'),
		exclude: Object.hasOwn(value, 'exclude') ? parsePatterns(value.exclude, 'exclude') : [],
		licenses: parseLicenses(value.license)
	};
}

export function publicationDecision(file: string, policy?: PublishPolicy) {
	if (
		file
			.split('/')
			.some((segment) => !segment || segment.startsWith('.') || segment === 'publish.yaml') ||
		file.includes('\\')
	)
		return { public: false, reason: 'Reserved path' };
	if (!policy) return { public: false, reason: 'No publish.yaml' };
	const excluded = policy.exclude.find((pattern) => path.posix.matchesGlob(file, pattern));
	if (excluded) return { public: false, reason: `Excluded by ${excluded}` };
	const included = policy.include.find((pattern) => path.posix.matchesGlob(file, pattern));
	return included
		? { public: true, reason: `Included by ${included}` }
		: { public: false, reason: 'Not included' };
}

const policySnapshots = new AsyncLocalStorage<Map<string, Map<string, PublishPolicy>>>();

/** One pipeline pass uses one checked policy snapshot; retries get a fresh scope. */
export function withPublicationPolicies<T>(build: () => T): T {
	return policySnapshots.run(new Map(), build);
}

export function coursePolicies(
	repo: string,
	project = resolveProject(process.cwd(), repo)
): ReadonlyMap<string, PublishPolicy> {
	const snapshot = policySnapshots.getStore();
	const key = projectIdentity(project);
	const saved = snapshot?.get(key);
	if (saved) return saved;
	const policies = new Map<string, PublishPolicy>();
	const visible = projectSourceFilter(project);
	const directories = [
		'',
		...readdirSync(project.contentDir, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name)
	];
	for (const directory of directories) {
		const relative = path.posix.join(directory, 'publish.yaml');
		const file = path.join(project.contentDir, relative);
		if (!visible(relative) || !existsSync(file)) continue;
		try {
			if (!lstatSync(file).isFile() || realpathSync(file) !== file)
				throw new Error('Policy must be a regular file');
			if (project.discovery === 'git') {
				const scope = path.dirname(file);
				const repository = sourceRepository(project, scope);
				if (repository) {
					if (
						!repository.tracked
							.toString()
							.split('\0')
							.some((entry) => entry.slice(entry.indexOf('\t') + 1) === 'publish.yaml')
					)
						throw new Error('Policy must be tracked by its owning repository');
				} else {
					execFileSync('git', ['-C', scope, 'ls-files', '--error-unmatch', '--', 'publish.yaml'], {
						stdio: 'pipe'
					});
				}
			}
			policies.set(directory, parsePublishPolicy(readFileSync(file, 'utf8')));
		} catch (error) {
			throw new Error(`${file}: invalid or untracked publication policy`, { cause: error });
		}
	}
	snapshot?.set(key, policies);
	return policies;
}

export function publicationResolver(
	repo: string,
	project: ResolvedProject = resolveProject(process.cwd(), repo)
) {
	if (project.publication === 'public') {
		const visible = projectSourceFilter(project);
		return (relative: string) => ({
			public: visible(relative) && !relative.split('/').includes('publish.yaml'),
			reason: 'Project publication is public; reserved paths stay private.'
		});
	}
	if (project.publication === 'private')
		return (_relative: string) => ({ public: false, reason: 'Project publication is private.' });
	const policies = coursePolicies(repo, project);
	return (relative: string) => {
		const { directory, file } = policyPath(relative);
		const decision = publicationDecision(file, policies.get(directory));
		return {
			...decision,
			reason: `${path.posix.join(directory, 'publish.yaml')}: ${decision.reason}`
		};
	};
}

function policyPath(relative: string) {
	const separator = relative.indexOf('/');
	if (separator < 1) return { directory: '', file: relative };
	return { directory: relative.slice(0, separator), file: relative.slice(separator + 1) };
}

export function publicationFilter(repo: string, project = resolveProject(process.cwd(), repo)) {
	const resolve = publicationResolver(repo, project);
	return (relative: string) => resolve(relative).public;
}

export function courseLicenseResolver(repo: string, project = resolveProject(process.cwd(), repo)) {
	const policies = coursePolicies(repo, project);
	return (relative: string) => {
		const { directory, file } = policyPath(relative);
		return policies
			.get(directory)
			?.licenses.find(
				({ include }) =>
					!include || include.some((pattern) => path.posix.matchesGlob(file, pattern))
			)?.notice;
	};
}
