import {
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	type BigIntStats
} from 'node:fs';
import path from 'node:path';
import type { ContentManifest } from '../../src/lib/types';
import type { FullSlug } from './slug';
import { contentHash } from './content-hash';
import { validLookups, type LinkLookup } from './link-lookups';
import { captureCopyValidation, copyChanged, restoreCopyValidation, writeChanged } from './output';

export { contentHash };
export type ContentEdition = 'public' | 'full';
export interface ContentSummary {
	slug: FullSlug;
	rel: string;
	frontmatter: Record<string, unknown> & { title: string };
	heading?: string;
	title: string;
	description: string;
	tags: string[];
	toc: { depth: number; text: string; slug: string }[];
	draft: boolean;
	hasMermaid: boolean;
	wordCount: number;
}
export interface TransclusionDependency {
	target: string;
	selector?: string;
	fingerprint?: string;
}
export interface ParseDiagnostics {
	parseWarnings: string[];
	unknownLanguages?: Record<string, number>;
}
export interface ContentCachePage extends ParseDiagnostics {
	parseKey: string;
	summary: ContentSummary;
	outgoing: string[];
	guideLinks?: string[];
	transcludes: TransclusionDependency[];
	linkWarnings: string[];
	lookups?: LinkLookup[];
	transclusionWarnings: string[];
	body?: string;
	bodyKey?: string;
	tikz?: string[];
	document?: string;
	documentKey?: string;
}
export interface ContentCacheIndex {
	schema: 1;
	renderer: string;
	context: string;
	bodyContext?: string;
	tikzRenderer?: string;
	manifest?: { sha256: string; generatedAt: string };
	pages: Record<string, ContentCachePage>;
}
export interface ContentBody {
	html: string;
	markdown: string;
	clipboardMarkdown: string;
}

function validTimestamp(value: unknown): value is string {
	return typeof value === 'string' && new Date(value).toJSON() === value;
}

function localManifestIdentity(file: string) {
	const bytes = readRegular(path.dirname(file), path.basename(file));
	if (!bytes) return;
	try {
		const generatedAt = JSON.parse(bytes.toString('utf8'))?.generatedAt;
		if (validTimestamp(generatedAt)) return { generatedAt, sha256: contentHash(bytes) };
	} catch {}
}

export function emitContentManifest(
	file: string,
	manifest: ContentManifest,
	previous?: ContentCacheIndex['manifest']
) {
	const indent = manifest.fileCourses ? undefined : 1;
	const serialize = (generatedAt: string) => {
		const bytes = JSON.stringify({ ...manifest, generatedAt }, null, indent);
		return { bytes, sha256: contentHash(bytes), generatedAt };
	};
	const saved = previous ?? localManifestIdentity(file);
	let output = serialize(saved?.generatedAt ?? manifest.generatedAt);
	if (saved && output.sha256 !== saved.sha256) output = serialize(manifest.generatedAt);
	writeChanged(file, output.bytes);
	manifest.generatedAt = output.generatedAt;
	return { sha256: output.sha256, generatedAt: output.generatedAt };
}

const digest = /^[a-f0-9]{64}$/;
export const contentObjectPath = /^content\/(?:public|full)\/(?:bodies|docs)\/[a-f0-9]{64}\.json$/;
const strings = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Refuse symlinks at every level; restored manifests contain portable paths only. */
function readRegular(cache: string, relative: string): Buffer | undefined {
	try {
		const root = realpathSync(cache);
		if (root !== path.resolve(cache)) return;
		const file = path.join(root, relative);
		if (realpathSync(file) !== file || !lstatSync(file).isFile()) return;
		return readFileSync(file);
	} catch {
		return;
	}
}

function writeOwned(cache: string, relative: string, bytes: string | Uint8Array) {
	const root = path.resolve(cache);
	mkdirSync(root, { recursive: true });
	if (realpathSync(root) !== root)
		throw new Error('Content cache must have owned directory ancestors');
	let directory = root;
	for (const segment of relative.split('/').slice(0, -1)) {
		directory = path.join(directory, segment);
		const info = lstatSync(directory, { throwIfNoEntry: false });
		if (info && (!info.isDirectory() || realpathSync(directory) !== directory))
			throw new Error('Content cache must have owned directory ancestors');
		if (!info) mkdirSync(directory);
	}
	const target = path.join(root, relative);
	const info = lstatSync(target, { throwIfNoEntry: false });
	if (info && (!info.isFile() || realpathSync(target) !== target))
		throw new Error('Content cache entries must be owned regular files');
	writeChanged(target, bytes);
}

function ownedObject(
	value: unknown,
	edition: ContentEdition,
	kind?: 'bodies' | 'docs'
): value is string {
	return (
		typeof value === 'string' &&
		contentObjectPath.test(value) &&
		value.startsWith(`content/${edition}/${kind ?? ''}`)
	);
}

export function readContentObject(cache: string, relative: string, edition: ContentEdition) {
	if (!ownedObject(relative, edition)) return;
	return readObjectFile(path.resolve(cache, relative));
}

function readObjectFile(file: string): Buffer | undefined {
	const bytes = readRegular(path.dirname(file), path.basename(file));
	if (!bytes || contentHash(bytes) !== path.basename(file, '.json')) return;
	return bytes;
}

/** Emit by dependency identity, validating cached bytes whenever either file changes. */
export function emitContentDocument(
	cache: string,
	edition: ContentEdition,
	record: ContentCachePage,
	key: string,
	destination: string,
	create: () => unknown,
	development = false,
	deferValidation = false
): number {
	// Only the narrowed pipeline may defer unchanged copies: it independently
	// verifies the complete output tree and retries with full validation on mismatch.
	if (development && deferValidation && record.documentKey === key) {
		const output = lstatSync(destination, { bigint: true, throwIfNoEntry: false });
		if (output?.isFile() && output.dev !== 0n && output.ino > 0n) return Number(output.size);
	}
	if (
		record.documentKey === key &&
		ownedObject(record.document, edition, 'docs') &&
		ownedFileStamp(path.resolve(cache, record.document))
	) {
		const copied = copyChanged(
			path.resolve(cache, record.document),
			destination,
			development,
			readObjectFile
		);
		if (copied !== undefined) return copied;
	}
	const bytes = Buffer.from(JSON.stringify(create()));
	record.document = writeContentObject(cache, edition, 'docs', bytes);
	record.documentKey = key;
	if (development) {
		const copied = copyChanged(
			path.resolve(cache, record.document),
			destination,
			true,
			readObjectFile
		);
		if (copied === undefined) throw new Error('Generated content document failed validation');
		return copied;
	} else writeChanged(destination, bytes);
	return bytes.byteLength;
}

function pageDocumentPath(relative: unknown): relative is string {
	return (
		typeof relative === 'string' &&
		relative.startsWith('build/generated/pages/') &&
		relative.endsWith('.json') &&
		!relative.includes('\\') &&
		!relative.split('/').some((segment) => !segment || segment === '.' || segment === '..')
	);
}

/** Persist only validated document copies inside this edition and site. */
export function captureContentDocumentValidation(
	cache: string,
	site: string,
	edition: ContentEdition
) {
	const files: [string, string, string, string][] = [];
	for (const copy of captureCopyValidation(readObjectFile)) {
		const source = path.relative(cache, copy.source).split(path.sep).join('/');
		const destination = path.relative(site, copy.destination).split(path.sep).join('/');
		if (ownedObject(source, edition, 'docs') && pageDocumentPath(destination))
			files.push([source, destination, copy.input, copy.output]);
	}
	return { version: 1, files };
}

/** The caller has already matched saved engine, source and output fingerprints. */
export function restoreContentDocumentValidation(
	cache: string,
	site: string,
	edition: ContentEdition,
	saved: unknown,
	outputs: ReadonlyMap<string, Readonly<BigIntStats>>
) {
	if (!saved || typeof saved !== 'object' || !('version' in saved) || saved.version !== 1) return;
	if (!('files' in saved) || !Array.isArray(saved.files)) return;
	for (const entry of saved.files) {
		if (
			!Array.isArray(entry) ||
			entry.length !== 4 ||
			!ownedObject(entry[0], edition, 'docs') ||
			!pageDocumentPath(entry[1]) ||
			typeof entry[2] !== 'string' ||
			typeof entry[3] !== 'string'
		)
			continue;
		const [source, destination, input, output] = entry;
		const file = path.resolve(site, destination);
		const observed = outputs.get(file);
		if (observed)
			restoreCopyValidation(
				{ source: path.resolve(cache, source), destination: file, input, output },
				observed,
				readObjectFile
			);
	}
}

export function readContentBody(cache: string, relative: string, edition: ContentEdition) {
	if (!ownedObject(relative, edition, 'bodies')) return;
	try {
		const bytes = readContentObject(cache, relative, edition);
		if (!bytes) return;
		const body: unknown = JSON.parse(bytes.toString());
		if (
			body &&
			typeof body === 'object' &&
			'html' in body &&
			typeof body.html === 'string' &&
			'markdown' in body &&
			typeof body.markdown === 'string' &&
			'clipboardMarkdown' in body &&
			typeof body.clipboardMarkdown === 'string'
		)
			return body as ContentBody;
	} catch {
		return;
	}
}

// Keep only validation metadata for the current development selection, never HTML.
const validatedBodies = new Map<string, string>();

/** Save only prior validation observations, never freshly stat unvalidated bytes. */
export function captureContentBodyValidation(cache: string, edition: ContentEdition) {
	const files: [string, string][] = [];
	for (const [file, stamp] of validatedBodies) {
		const relative = path.relative(cache, file).split(path.sep).join('/');
		if (ownedObject(relative, edition, 'bodies')) files.push([relative, stamp]);
	}
	return { version: 1, files };
}

/** Called only after saved engine, source and output identities have been validated. */
export function restoreContentBodyValidation(
	cache: string,
	edition: ContentEdition,
	saved: unknown
) {
	if (!saved || typeof saved !== 'object' || !('version' in saved) || saved.version !== 1) return;
	if (!('files' in saved) || !Array.isArray(saved.files)) return;
	for (const entry of saved.files) {
		if (
			!Array.isArray(entry) ||
			entry.length !== 2 ||
			!ownedObject(entry[0], edition, 'bodies') ||
			typeof entry[1] !== 'string'
		)
			continue;
		// readContentBodies still compares this observation with a fresh owned
		// file identity before skipping byte validation. Lazy reads recheck hashes.
		validatedBodies.set(path.resolve(cache, entry[0]), entry[1]);
	}
}

function ownedFileStamp(file: string) {
	try {
		const info = lstatSync(file, { bigint: true, throwIfNoEntry: false });
		if (!info?.isFile() || realpathSync(file) !== file) return;
		return [info.dev, info.ino, info.mode, info.size, info.mtimeNs, info.ctimeNs].join(':');
	} catch {
		return;
	}
}

function bodyReader(cache: string, relative: string, edition: ContentEdition) {
	return () => {
		const body = readContentBody(cache, relative, edition);
		if (!body) throw new Error(`Content body changed after validation: ${relative}`);
		return body;
	};
}

/** Validate body references eagerly; read their bytes only when a document needs rebuilding. */
export function readContentBodies(
	cache: string,
	edition: ContentEdition,
	relatives: Iterable<string>,
	development = false
) {
	const readers = new Map<string, () => ContentBody>();
	const selected = new Set<string>();
	for (const relative of new Set(relatives)) {
		if (!ownedObject(relative, edition, 'bodies')) continue;
		const file = path.resolve(cache, relative);
		selected.add(file);
		const stamp = development ? ownedFileStamp(file) : undefined;
		if (stamp && validatedBodies.get(file) === stamp) {
			readers.set(relative, bodyReader(cache, relative, edition));
			continue;
		}
		if (development) validatedBodies.delete(file);
		const body = readContentBody(cache, relative, edition);
		if (!body) continue;
		readers.set(relative, development ? bodyReader(cache, relative, edition) : () => body);
		if (stamp) validatedBodies.set(file, stamp);
	}
	if (development)
		for (const file of validatedBodies.keys())
			if (!selected.has(file)) validatedBodies.delete(file);
	return readers;
}

export function validParseDiagnostics(value: unknown): value is ParseDiagnostics {
	if (!value || typeof value !== 'object') return false;
	const { parseWarnings, unknownLanguages } = value as ParseDiagnostics;
	return (
		strings(parseWarnings) &&
		(unknownLanguages === undefined ||
			(!!unknownLanguages &&
				typeof unknownLanguages === 'object' &&
				!Array.isArray(unknownLanguages) &&
				Object.values(unknownLanguages).every((count) => Number.isInteger(count) && count > 0)))
	);
}

function validPage(value: unknown, edition: ContentEdition): value is ContentCachePage {
	if (!value || typeof value !== 'object') return false;
	const page = value as ContentCachePage;
	const summary = page.summary;
	return (
		digest.test(page.parseKey) &&
		!!summary &&
		typeof summary === 'object' &&
		typeof summary.rel === 'string' &&
		typeof summary.slug === 'string' &&
		typeof summary.title === 'string' &&
		typeof summary.description === 'string' &&
		!!summary.frontmatter &&
		typeof summary.frontmatter === 'object' &&
		!Array.isArray(summary.frontmatter) &&
		typeof summary.draft === 'boolean' &&
		typeof summary.hasMermaid === 'boolean' &&
		Number.isFinite(summary.wordCount) &&
		strings(summary.tags) &&
		Array.isArray(summary.toc) &&
		summary.toc.every(
			(entry) =>
				entry &&
				Number.isFinite(entry.depth) &&
				typeof entry.text === 'string' &&
				typeof entry.slug === 'string'
		) &&
		strings(page.outgoing) &&
		(page.guideLinks === undefined || strings(page.guideLinks)) &&
		validParseDiagnostics(page) &&
		strings(page.linkWarnings) &&
		(page.lookups === undefined || validLookups(page.lookups)) &&
		strings(page.transclusionWarnings) &&
		Array.isArray(page.transcludes) &&
		page.transcludes.every(
			(entry) =>
				entry &&
				typeof entry.target === 'string' &&
				(entry.selector === undefined || typeof entry.selector === 'string') &&
				(entry.fingerprint === undefined ||
					(typeof entry.fingerprint === 'string' && digest.test(entry.fingerprint)))
		) &&
		(page.body === undefined || ownedObject(page.body, edition, 'bodies')) &&
		(page.bodyKey === undefined || digest.test(page.bodyKey)) &&
		(page.tikz === undefined ||
			(strings(page.tikz) && page.tikz.every((key) => digest.test(key)))) &&
		(page.document === undefined || ownedObject(page.document, edition, 'docs')) &&
		(page.documentKey === undefined || digest.test(page.documentKey))
	);
}

export function readCheckedPayload(cache: string, relative: string) {
	try {
		const bytes = readRegular(cache, relative);
		if (!bytes) return;
		const serialized = bytes.toString();
		const { checksum, ...payload } = JSON.parse(serialized);
		// The writer appends the checksum to an already serialized payload.
		// Validate those bytes without serializing the whole catalog again.
		const suffix = `,"checksum":${JSON.stringify(checksum)}}`;
		const checked =
			serialized.endsWith(suffix) &&
			checksum === contentHash(serialized.slice(0, -suffix.length) + '}');
		if (checked || checksum === contentHash(JSON.stringify(payload))) return payload;
	} catch {
		return;
	}
}

export function writeCheckedPayload(cache: string, relative: string, value: object) {
	const payload = JSON.stringify(value);
	writeOwned(cache, relative, `${payload.slice(0, -1)},"checksum":"${contentHash(payload)}"}`);
}

export function tikzCacheFile(key: string) {
	if (!digest.test(key)) throw new Error('Invalid TikZ cache key');
	return `tikz/${key}.json`;
}

export function readTikz(cache: string, key: string): string | undefined {
	const saved = readCheckedPayload(cache, tikzCacheFile(key));
	if (saved?.key === key && typeof saved.svg === 'string' && saved.svg.startsWith('<svg '))
		return saved.svg;
}

export function checkpointTikz(cache: string, edition: ContentEdition, keys: Iterable<string>) {
	writeCheckedPayload(cache, `tikz-checkpoint-${edition}.json`, { keys: [...keys] });
}

export function resetTikzCheckpoints(cache: string) {
	for (const edition of ['public', 'full'] as const) checkpointTikz(cache, edition, []);
}

export function completedTikzFiles(cache: string) {
	const files = new Set<string>();
	for (const edition of ['public', 'full']) {
		const keys = readCheckedPayload(cache, `tikz-checkpoint-${edition}.json`)?.keys;
		if (!strings(keys)) continue;
		for (const key of keys)
			if (digest.test(key) && readTikz(cache, key)) files.add(tikzCacheFile(key));
	}
	return [...files].sort();
}

function parsePath(key: string) {
	if (!digest.test(key)) throw new Error('Invalid parsed content cache key');
	return `stage1/${key.slice(0, 2)}/${key}.json`;
}

export function readContentParse(cache: string, key: string): unknown {
	const relative = parsePath(key);
	if (!existsSync(path.join(cache, relative))) return;
	const saved = readCheckedPayload(cache, relative);
	return saved?.schema === 2 && saved.key === key ? saved.note : undefined;
}

export function writeContentParse(cache: string, key: string, note: object) {
	writeCheckedPayload(cache, parsePath(key), { schema: 2, key, note });
}

export function readContentIndex(cache: string, edition: ContentEdition, renderer: string) {
	try {
		const index = readCheckedPayload(cache, `content-current-${edition}.json`);
		if (
			!index ||
			index.schema !== 1 ||
			index.renderer !== renderer ||
			!digest.test(index.context) ||
			(index.bodyContext !== undefined && !digest.test(index.bodyContext)) ||
			(index.tikzRenderer !== undefined && !digest.test(index.tikzRenderer)) ||
			(index.manifest !== undefined &&
				(!digest.test(index.manifest.sha256) || !validTimestamp(index.manifest.generatedAt))) ||
			!index.pages ||
			typeof index.pages !== 'object' ||
			Array.isArray(index.pages) ||
			!Object.entries(index.pages).every(
				([relative, page]) => validPage(page, edition) && page.summary.rel === relative
			)
		)
			return;
		return index as ContentCacheIndex;
	} catch {
		return;
	}
}

export function writeContentObject(
	cache: string,
	edition: ContentEdition,
	kind: 'bodies' | 'docs',
	bytes: string | Uint8Array
) {
	const relative = `content/${edition}/${kind}/${contentHash(bytes)}.json`;
	writeOwned(cache, relative, bytes);
	return relative;
}

/** Commit the current selection only after the compiler completed all output checks. */
export function writeContentIndex(
	cache: string,
	edition: ContentEdition,
	index: ContentCacheIndex
) {
	const parses = new Set<string>();
	const files = new Set<string>([`content-current-${edition}.json`]);
	for (const page of Object.values(index.pages)) {
		parses.add(parsePath(page.parseKey));
		if (page.body) files.add(page.body);
		for (const key of page.tikz ?? []) files.add(tikzCacheFile(key));
		if (page.document) files.add(page.document);
	}
	writeOwned(cache, 'stage1-current.json', JSON.stringify([...parses].sort()));
	writeCheckedPayload(cache, `content-current-${edition}.json`, index);
	selectContentFiles(cache, edition, files);
}

export function selectContentFiles(
	cache: string,
	edition: ContentEdition,
	files: Iterable<string>
) {
	writeOwned(cache, `content-files-current-${edition}.json`, JSON.stringify([...files].sort()));
}

/** Earlier targets may already be expanded, so the safe reverse closure is not depth limited. */
export function transclusionClosure(
	pages: Iterable<ContentCachePage>,
	changed: ReadonlySet<string>,
	selectionChanged: (dependency: TransclusionDependency) => boolean = () => true
) {
	const affected = new Set(changed);
	if (!affected.size) return affected;
	const consumers = new Map<string, { slug: string; dependency: TransclusionDependency }[]>();
	for (const page of pages) {
		for (const dependency of page.transcludes) {
			const uses = consumers.get(dependency.target) ?? [];
			uses.push({ slug: page.summary.slug, dependency });
			consumers.set(dependency.target, uses);
		}
	}
	for (const target of affected) {
		for (const { slug, dependency } of consumers.get(target) ?? []) {
			if (!affected.has(slug) && selectionChanged(dependency)) affected.add(slug);
		}
	}
	return affected;
}
