import type { Root } from 'hast';
import { rewriteContentUrls } from './content-urls';
import { joinSegments, transformLink, type FullSlug, type TransformOptions } from './slug';

interface LinkContext {
	transformOptions: TransformOptions;
	linkAuditSlugs: ReadonlySet<string>;
	droppedSlugs: ReadonlySet<string>;
	fileRoutes: ReadonlyMap<string, string>;
	assetPaths: ReadonlyMap<string, string>;
}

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

interface LinkSource {
	slug: FullSlug;
	rel: string;
}

export class PageResolution {
	readonly #page: LinkSource;
	readonly #warn: (message: string) => void;
	readonly #context: LinkContext;
	readonly #lookups: LinkLookup[] | undefined;

	constructor(
		page: LinkSource,
		context: LinkContext,
		edition: 'full' | 'public',
		warn: (message: string) => void
	) {
		this.#page = page;
		this.#warn = warn;
		this.#context = context;
		this.#lookups = edition === 'full' ? [] : undefined;
	}

	#read<K extends Query>(kind: K, target: string): ReturnType<(typeof queries)[K]>;
	#read(kind: Query, target: string) {
		const value = queries[kind](this.#context, target, this.#page.slug);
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
		const source = `${this.#page.rel} -> "${destination}"`;
		if (this.#read('dropped', target)) {
			const reference = kind === 'link' ? 'link' : 'asset-ref';
			this.#warn(
				`${reference}-to-dropped-file: ${source} (target "${target}" excluded by whitelist — review!)`
			);
			return;
		}
		const diagnostic =
			kind === 'link' ? 'broken link (also broken on live site)' : 'broken asset ref';
		this.#warn(`${diagnostic}: ${source} (resolved to "${target}")`);
	}

	finish(tree: Root, hasTransclusions: boolean) {
		rewriteContentUrls(tree, this.#page.slug, { get: (target) => this.#read('asset', target) });
		const lookups = this.#lookups;
		const bodyInputs =
			lookups && !hasTransclusions
				? lookups.filter(([kind]) => !Object.hasOwn(auditQueries, kind))
				: tree;
		return { lookups, bodyInputs };
	}
}

export function unchangedLinks(slug: FullSlug, context: LinkContext, trace: LinkLookup[]) {
	for (const [kind, target, prior] of trace) {
		if ((queries[kind](context, target, slug) ?? null) !== prior) return false;
	}
	return true;
}
