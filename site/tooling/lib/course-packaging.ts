import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isCourse } from '../../src/lib/course-navigation';
import { textExportUrl } from '../../src/lib/text-exports';
import { fileRoute, type CourseFile } from '../../src/lib/files';
import type { ContentManifest, NavNode, PageDoc } from '../../src/lib/types';
import type { ContentRouting } from '../../worker/content-runtime';
import type { CoursePackages } from '../../worker/course-packages';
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

function urlPath(file: string) {
	return '/' + file.split('/').map(encodeURIComponent).join('/');
}

/** Course packages point to immutable assets already captured by the full edition. */
export function captureCoursePackages(
	full: CapturedEdition,
	scopedBodies: string,
	searchPlan: string,
	navigation: SiteMetadata['navigation']
) {
	const manifest = read<ContentManifest>(path.join(full.metadata, 'manifest.json'));
	const routing = read<ContentRouting>(path.join(full.metadata, 'routing.json'));
	const nav = read<NavNode[]>(path.join(full.metadata, 'nav.json'));
	const variants = new Set(read<string[]>(path.join(scopedBodies, 'variants.json')));
	const packages: CoursePackages = Object.create(null);
	const search: CourseSearchPlan[] = [];
	for (const node of nav) {
		const course = node.segment;
		if (
			!isCourse(node, navigation) ||
			!course ||
			course === '.' ||
			course === '..' ||
			/[\\/%?#]/.test(course)
		)
			continue;
		const directory = path.join(full.metadata, 'courses', course);
		const pages: Record<string, boolean> = Object.create(null);
		const assets: Record<string, string> = Object.create(null);
		const routes = new Set<string>(
			routing.routes.filter(
				(route) =>
					route === '/' + encodeURIComponent(course) ||
					route.startsWith('/' + encodeURIComponent(course) + '/')
			)
		);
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
			for (const asset of [
				textExportUrl(page.slug),
				textExportUrl(page.slug, 'txt'),
				'/_og/notes' + urlPath(page.slug) + '.png'
			])
				if (Object.hasOwn(routing.assets, asset)) assets[asset] = routing.assets[asset];
			if (page.slug.endsWith('/index') && Object.hasOwn(manifest.pages, page.slug.slice(0, -6)))
				continue;
			if (!page.locked) pageFiles.push(pageFile);
		}
		for (const filename of manifest.assets) {
			if (!filename.startsWith(course + '/')) continue;
			const route = urlPath(filename);
			if (Object.hasOwn(routing.assets, route)) assets[route] = routing.assets[route];
			const extension = route + '.html';
			if (manifest.htmlAssets.includes(filename) && Object.hasOwn(routing.assets, extension))
				assets[extension] = routing.assets[extension];
		}
		const catalogName = '_files/index/' + course + '.json';
		const catalogPaths = new Set<string>();
		if (Object.hasOwn(full.sources, catalogName)) {
			const catalogUrl = urlPath(catalogName);
			assets[catalogUrl] = routing.assets[catalogUrl];
			routes.add(fileRoute(course, ''));
			catalogPaths.add('');
			for (const file of read<CourseFile[]>(full.sources[catalogName])) {
				for (const reference of [file.download, file.history, file.rmdPreview]) {
					if (reference && Object.hasOwn(routing.assets, reference))
						assets[reference] = routing.assets[reference];
				}
				const parts = file.path.split('/');
				for (let depth = 1; depth <= parts.length; depth++) {
					const child = parts.slice(0, depth).join('/');
					catalogPaths.add(child);
					routes.add(fileRoute(course, child));
				}
			}
		}
		const hasSearch = pageFiles.length > 0 || catalogPaths.size > 0;
		if (hasSearch) {
			search.push({
				course,
				output: path.join(directory, 'pagefind'),
				pageFiles,
				catalogPaths: [...catalogPaths]
			});
		}
		const overview = manifest.pages[course + '/README'] ?? manifest.pages[course + '/index'];
		packages[course] = {
			title: overview?.title ?? node.title,
			pages,
			assets,
			routes: [...routes],
			search: hasSearch
		};
	}
	writeFileSync(path.join(full.metadata, 'courses.json'), JSON.stringify(packages));
	writeFileSync(searchPlan, JSON.stringify(search));
}
