import { transformLink, type FullSlug, type TransformOptions } from './slug';

interface LinkContext {
	transformOptions: TransformOptions;
	linkAuditSlugs: ReadonlySet<string>;
	droppedSlugs: ReadonlySet<string>;
	fileRoutes: ReadonlyMap<string, string>;
	assetPaths: ReadonlyMap<string, string>;
}

const queries = ['link', 'emitted', 'dropped', 'file', 'asset'] as const;
type Query = (typeof queries)[number];
export type LinkLookup = [Query, string, string | boolean | null];

export function validLookups(value: unknown): value is LinkLookup[] {
	return (
		Array.isArray(value) &&
		value.every(
			(entry) =>
				Array.isArray(entry) &&
				entry.length === 3 &&
				queries.includes(entry[0]) &&
				typeof entry[1] === 'string' &&
				(entry[2] === null || typeof entry[2] === 'string' || typeof entry[2] === 'boolean')
		)
	);
}

export function pageLinks(slug: FullSlug, context: LinkContext, trace?: LinkLookup[]) {
	function lookup<T extends string | boolean | undefined>(kind: Query, target: string, value: T) {
		trace?.push([kind, target, value ?? null]);
		return value;
	}
	return {
		link: (target: string) =>
			lookup('link', target, transformLink(slug, target, context.transformOptions)),
		emitted: (target: string) => lookup('emitted', target, context.linkAuditSlugs.has(target)),
		dropped: (target: string) => lookup('dropped', target, context.droppedSlugs.has(target)),
		file: (target: string) => lookup('file', target, context.fileRoutes.get(target)),
		asset: (target: string) => lookup('asset', target, context.assetPaths.get(target))
	};
}

export function unchangedLinks(slug: FullSlug, context: LinkContext, trace: LinkLookup[]) {
	const links = pageLinks(slug, context);
	return trace.every(([kind, target, prior]) => (links[kind](target) ?? null) === prior);
}
