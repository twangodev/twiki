import type { ContentProvider, ContentContext } from './content-provider';
import type { ScopedContent } from '../../../worker/course-packages';
import type { ContentManifest, ManifestPage, PageDoc } from '../types';
import { createContentModel } from './content-model';
import { graphNodeForPage } from './graph-node';

function displaySlug(slug: string) {
	return slug === 'index' ? '/' : slug.replace(/\/index$/, '/');
}

function projectManifest(base: ContentManifest, full: ContentManifest, scope: ScopedContent) {
	const visible = { ...base.pages };
	for (const course of Object.values(scope.courses))
		for (const slug of Object.keys(course.pages)) {
			if (!Object.hasOwn(full.pages, slug)) throw new Error('Invalid course package page');
			visible[slug] = full.pages[slug];
		}
	const ids = new Set(Object.keys(visible).map(displaySlug));
	const active = (slug: string) => Object.hasOwn(scope.courses, slug.split('/')[0]);
	const links: ContentManifest['graph']['links'] = [];
	const backlinks = new Map<string, Set<string>>();
	const pages: Record<string, ManifestPage> = Object.create(null);
	for (const [slug, meta] of Object.entries(visible)) {
		const source = displaySlug(slug);
		const sourcePage = active(slug) ? (full.pages[slug] ?? meta) : meta;
		const outgoing = meta.locked ? [] : sourcePage.links.filter((target) => ids.has(target));
		pages[slug] = { ...meta, links: outgoing, backlinks: [] };
		for (const target of outgoing) {
			links.push({ source, target });
			if (target === source) continue;
			let sources = backlinks.get(target);
			if (!sources) backlinks.set(target, (sources = new Set()));
			sources.add(source);
		}
	}
	for (const [slug, meta] of Object.entries(pages))
		meta.backlinks = [...(backlinks.get(displaySlug(slug)) ?? [])].sort();

	const tags = Object.fromEntries(
		Object.entries(full.tags).flatMap(([tag, slugs]) => {
			const included = slugs.filter((slug) => Object.hasOwn(pages, slug));
			return included.length ? [[tag, included]] : [];
		})
	);
	const folders = [
		...new Set([
			...base.folders.filter((folder) => !active(folder)),
			...full.folders.filter(active)
		])
	];
	return {
		...base,
		pages,
		tags,
		folders,
		fileCourses: [
			...new Set([...(base.fileCourses ?? []), ...(full.fileCourses ?? []).filter(active)])
		],
		tree: {
			...base.tree,
			children: [
				...base.tree.children.filter((node) => !active(node.slug)),
				...full.tree.children.filter((node) => active(node.slug))
			].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
		},
		graph: {
			links,
			nodes: Object.values(pages).map((page) => graphNodeForPage(page, displaySlug(page.slug)))
		}
	} satisfies ContentManifest;
}

export function scopedContentProvider(
	context: ContentContext,
	scope: ScopedContent,
	base: ContentProvider,
	full: ContentProvider,
	readVariant: (course: string, slug: string) => Promise<PageDoc>
): ContentProvider {
	const manifest = Promise.all([base.manifest(), full.manifest()]).then(
		([publicManifest, fullManifest]) => projectManifest(publicManifest, fullManifest, scope)
	);
	const model = manifest.then(createContentModel);
	return {
		context,
		manifest: () => manifest,
		model: () => model,
		icons: () => base.icons(),
		async nav() {
			const [publicNav, fullNav] = await Promise.all([base.nav(), full.nav()]);
			const granted = (segment: string) => Object.hasOwn(scope.courses, segment);
			const replacement = new Map(
				fullNav.filter((node) => granted(node.segment)).map((node) => [node.segment, node])
			);
			const nodes = publicNav.map((node) => {
				const value = replacement.get(node.segment) ?? node;
				replacement.delete(node.segment);
				return value;
			});
			return [...nodes, ...replacement.values()];
		},
		async page(slug) {
			const metadata = (await manifest).pages[slug];
			if (!metadata) throw new Error('Unknown scoped page');
			const course = slug.split('/')[0];
			const granted = Object.hasOwn(scope.courses, course);
			const entries = granted ? scope.courses[course].pages : {};
			const document = Object.hasOwn(entries, slug)
				? entries[slug]
					? await readVariant(course, slug)
					: await full.page(slug)
				: await base.page(slug);
			if (document.slug !== slug || document.publication.public !== metadata.publication.public)
				throw new Error('Scoped page does not match snapshot');
			const listing =
				granted && document.publication.public && document.listing
					? (await full.page(slug)).listing
					: document.listing;
			const summaries = (await manifest).pages;
			const byId = new Map(
				Object.values(summaries).map((page) => [displaySlug(page.slug), page.title])
			);
			return {
				...document,
				listing,
				links: metadata.links,
				backlinks: metadata.backlinks.map((id) => ({ slug: id, title: byId.get(id) ?? id }))
			};
		}
	};
}
