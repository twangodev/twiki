import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isCourse } from '../../src/lib/course-navigation';
import { textExportUrl } from '../../src/lib/text-exports';
import { courseRouteMatcher, fileIndexUrl, isCourseSegment } from '../../src/lib/course-paths.js';
import type { CourseFile } from '../../src/lib/files';
import type { ContentManifest, NavNode, PageDoc } from '../../src/lib/types';
import { assetUrlPath as urlPath } from '../../worker/content-runtime';
import type { CoursePackages } from '../../worker/course-packages';
import { fileCatalogPaths, sluggify } from './slug';
import type { CapturedEdition } from './runtime-packaging';
import type { SiteMetadata } from './project-schema';

export interface CourseSearchPlan {
	course: string;
	output: string;
	pageFiles: string[];
	catalogPaths: string[];
}

function read<T>(file: string): T {
	return JSON.parse(readFileSync(file, 'utf8')) as T;
}

function requireDistinctCourseSlugs(
	manifest: ContentManifest,
	catalogs: ReadonlyMap<string, string>
) {
	const folders = new Set(catalogs.keys());
	for (const { relativePath } of Object.values(manifest.pages))
		if (relativePath?.includes('/')) folders.add(relativePath.split('/')[0]);
	const owners = new Map<string, string>();
	for (const folder of [...folders].sort()) {
		const slug = sluggify(folder);
		const owner = owners.get(slug);
		if (owner !== undefined)
			throw new Error(`Course folders "${owner}" and "${folder}" share the grant "${slug}"`);
		owners.set(slug, folder);
	}
}

/** Course packages point to immutable assets already captured by the full edition. */
export function captureCoursePackages(
	full: CapturedEdition,
	scopedBodies: string,
	searchPlan: string,
	navigation: SiteMetadata['navigation']
) {
	const manifest = read<ContentManifest>(path.join(full.metadata, 'manifest.json'));
	requireDistinctCourseSlugs(manifest, full.fileCatalogs);
	const { routing } = full;
	const nav = read<NavNode[]>(path.join(full.metadata, 'nav.json'));
	const variants = new Set(read<string[]>(path.join(scopedBodies, 'variants.json')));
	const packages: CoursePackages = Object.create(null);
	const search: CourseSearchPlan[] = [];
	for (const node of nav) {
		const course = node.segment;
		if (!isCourse(node, navigation) || !isCourseSegment(course)) continue;
		const directory = path.join(full.metadata, 'courses', course);
		const pages: Record<string, boolean> = Object.create(null);
		const assets: Record<string, string> = Object.create(null);
		function includeAsset(route: string | undefined) {
			if (route && Object.hasOwn(routing.assets, route)) assets[route] = routing.assets[route];
		}
		const pageFiles: string[] = [];
		for (const page of Object.values(manifest.pages)) {
			if (!page.slug.startsWith(course + '/') || page.publication.public) continue;
			const filename = page.slug + '.json';
			let pageFile = path.join(full.metadata, 'pages', filename);
			pages[page.slug] = variants.has(page.slug);
			if (pages[page.slug]) {
				const document = read<PageDoc>(pageFile);
				Object.assign(document, read<Partial<PageDoc>>(path.join(scopedBodies, filename)));
				pageFile = path.join(directory, 'pages', filename);
				mkdirSync(path.dirname(pageFile), { recursive: true });
				writeFileSync(pageFile, JSON.stringify(document));
			}
			includeAsset(textExportUrl(page.slug));
			includeAsset(textExportUrl(page.slug, 'txt'));
			includeAsset('/_og/notes' + urlPath(page.slug) + '.png');
			if (page.slug.endsWith('/index') && Object.hasOwn(manifest.pages, page.slug.slice(0, -6)))
				continue;
			if (!page.locked) pageFiles.push(pageFile);
		}
		for (const filename of manifest.assets) {
			if (!filename.startsWith(course + '/')) continue;
			const route = urlPath(filename);
			includeAsset(route);
			if (manifest.htmlAssets.includes(filename)) includeAsset(route + '.html');
		}
		const catalog = full.fileCatalogs.get(course);
		let catalogPaths: string[] = [];
		if (catalog) {
			includeAsset(fileIndexUrl(course));
			const files = read<CourseFile[]>(catalog);
			catalogPaths = fileCatalogPaths(files);
			for (const file of files) {
				includeAsset(file.download);
				includeAsset(file.history);
				includeAsset(file.rmdPreview);
			}
		}
		const hasSearch = pageFiles.length > 0 || catalogPaths.length > 0;
		if (hasSearch) {
			search.push({
				course,
				output: path.join(directory, 'pagefind'),
				pageFiles,
				catalogPaths
			});
		}
		const overview = manifest.pages[course + '/README'] ?? manifest.pages[course + '/index'];
		packages[course] = {
			title: overview?.title ?? node.title,
			pages,
			assets,
			routes: routing.routes.filter(courseRouteMatcher(course)),
			search: hasSearch
		};
	}
	full.courses = packages;
	writeFileSync(searchPlan, JSON.stringify(search));
}
