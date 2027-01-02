import type { Root } from 'hast';
import type { ContentCachePage, ContentEdition } from './content-cache';
import { contentHash, renderedContentHash } from './content-hash';
import { rewriteContentUrls } from './content-urls';
import { joinSegments, transformLink, type FullSlug, type TransformOptions } from './slug';

interface LinkContext {
	transformOptions: TransformOptions;
	linkAuditSlugs: ReadonlySet<string>;
	droppedSlugs: ReadonlySet<string>;
	fileRoutes: ReadonlyMap<string, string>;
	assetPaths: ReadonlyMap<string, string>;
}

type FingerprintValue =
	string | boolean | readonly FingerprintValue[] | { [key: string]: FingerprintValue };
type FingerprintInputs<T> = Record<keyof T, FingerprintValue>;

const auditQueries = {
	emitted: (context: LinkContext, target: string) => context.linkAuditSlugs.has(target),
	dropped: (context: LinkContext, target: string) => context.droppedSlugs.has(target)
};
const queries = {
	...auditQueries,
	link: (context: LinkContext, target: string, slug: FullSlug) =>
		transformLink(slug, target, context.transformOptions),
	file: (context: LinkContext, target: string) => context.fileRoutes.get(target),
	asset: (context: LinkContext, target: string) => context.assetPaths.get(target)
};
type Query = keyof typeof queries;
export type LinkLookup = [Query, string, string | boolean | null];

export function validLookups(value: unknown): value is LinkLookup[] {
	return (
		Array.isArray(value) &&
		value.every(
			(entry) =>
				Array.isArray(entry) &&
				entry.length === 3 &&
				typeof entry[0] === 'string' &&
				Object.hasOwn(queries, entry[0]) &&
				typeof entry[1] === 'string' &&
				(entry[2] === null || typeof entry[2] === 'string' || typeof entry[2] === 'boolean')
		)
	);
}

function replayableLookups(record: ContentCachePage) {
	return record.transcludes.length === 0 ? record.lookups : undefined;
}

export class PageResolution {
	readonly #record: ContentCachePage;
	readonly #context: LinkContext;
	readonly #lookups: LinkLookup[] | undefined;

	constructor(record: ContentCachePage, context: LinkContext, edition: ContentEdition) {
		this.#record = record;
		record.linkWarnings = [];
		this.#context = context;
		this.#lookups = edition === 'full' ? [] : undefined;
	}

	static fingerprintInputs(context: LinkContext) {
		const { strategy, allSlugs, slugIndex } = context.transformOptions;
		return {
			transformOptions: {
				strategy,
				allSlugs,
				slugIndex: slugIndex !== undefined
			} satisfies FingerprintInputs<TransformOptions>,
			linkAuditSlugs: [...context.linkAuditSlugs],
			droppedSlugs: [...context.droppedSlugs],
			fileRoutes: [...context.fileRoutes],
			assetPaths: [...context.assetPaths]
		} satisfies FingerprintInputs<LinkContext>;
	}

	static canReplay(record: ContentCachePage, context: LinkContext) {
		const lookups = replayableLookups(record);
		if (!lookups) return false;
		for (const [kind, target, prior] of lookups) {
			if ((queries[kind](context, target, record.summary.slug) ?? null) !== prior) return false;
		}
		return true;
	}

	#read<K extends Query>(kind: K, target: string): ReturnType<(typeof queries)[K]>;
	#read(kind: Query, target: string) {
		const value = queries[kind](this.#context, target, this.#record.summary.slug);
		this.#lookups?.push([kind, target, value ?? null]);
		return value;
	}

	link(target: string) {
		return this.#read('link', target);
	}

	file(target: string) {
		return this.#read('file', target);
	}

	audit(kind: 'link' | 'asset', target: string, destination: string) {
		if (this.#read('emitted', target)) return;
		if (kind === 'link' && this.#read('emitted', joinSegments(target, 'index'))) return;
		const source = `${this.#record.summary.rel} -> "${destination}"`;
		if (this.#read('dropped', target)) {
			const reference = kind === 'link' ? 'link' : 'asset-ref';
			this.#record.linkWarnings.push(
				`${reference}-to-dropped-file: ${source} (target "${target}" excluded by whitelist — review!)`
			);
			return;
		}
		const diagnostic =
			kind === 'link' ? 'broken link (also broken on live site)' : 'broken asset ref';
		this.#record.linkWarnings.push(`${diagnostic}: ${source} (resolved to "${target}")`);
	}

	finish(tree: Root) {
		const record = this.#record;
		rewriteContentUrls(tree, record.summary.slug, { get: (target) => this.#read('asset', target) });
		record.lookups = this.#lookups;
		const bodyLookups = replayableLookups(record)?.filter(
			([kind]) => !Object.hasOwn(auditQueries, kind)
		);
		const previousKey = record.bodyKey;
		record.bodyKey = bodyLookups
			? contentHash(JSON.stringify([record.parseKey, bodyLookups]))
			: renderedContentHash([record.parseKey, tree]);
		return { bodyChanged: previousKey !== record.bodyKey };
	}
}
