/**
 * Cached readers for generated content used during prerendering and development.
 * Keep imports relative: the content pipeline also loads this module outside SvelteKit.
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ContentManifest, FolderListing, ManifestPage, NavNode, PageDoc } from '../types';
import { createContentModel } from './content-model';
import { site } from '../config';

/** `vite`/`bun` are always invoked from `site/`, so cwd-relative is stable. */
const GENERATED_DIR = path.resolve(process.cwd(), 'build/generated');

let manifestCache: ContentManifest | undefined;

export function resetContentCache() {
	manifestCache = undefined;
	navCache = undefined;
	pageDocCache.clear();
}

export function getManifest(): ContentManifest {
	if (!manifestCache) {
		const file = path.join(GENERATED_DIR, 'content-manifest.json');
		if (!existsSync(file)) {
			throw new Error(`Missing ${file} — run \`bun run content:prepare\` in site/.`);
		}
		manifestCache = JSON.parse(readFileSync(file, 'utf-8')) as ContentManifest;
	}
	return manifestCache;
}

/**
 * Canonical slug → display route (no leading/trailing slash; `''` = home).
 * Trailing `index` segments are trimmed from URLs.
 */
export function displayRoute(slug: string): string {
	if (slug === 'index') return '';
	if (slug.endsWith('/index')) return slug.slice(0, -'/index'.length);
	return slug;
}

/** Display route → canonical page slug, or undefined if no page lives there. */
export function pageSlugForRoute(route: string): string | undefined {
	const { pages } = getManifest();
	if (route === '') return pages['index'] ? 'index' : undefined;
	if (pages[route] && !route.endsWith('/index')) return route;
	if (pages[`${route}/index`]) return `${route}/index`;
	// A literal `…/index` URL is not canonical (the live site never emits it).
	return undefined;
}

const pageDocCache = new Map<string, PageDoc>();

/** Read a full page document (rendered HTML + TOC + backlinks) by slug. */
export function loadPage(slug: string): PageDoc {
	let doc = pageDocCache.get(slug);
	if (!doc) {
		const file = path.join(GENERATED_DIR, 'pages', `${slug}.json`);
		doc = JSON.parse(readFileSync(file, 'utf-8')) as PageDoc;
		pageDocCache.set(slug, doc);
	}
	return doc;
}

/** Folders that have no index page and therefore get a generated listing. */
export function listingFolders(): string[] {
	const m = getManifest();
	return m.folders.filter((f) => !m.pages[`${f}/index`] && !m.pages[f]);
}

/**
 * Every route served by the catch-all `[...slug]` page route:
 * all page display routes (including `''` = home) + generated folder listings.
 * Tag routes live under `src/routes/tags/` and are not included here.
 */
export function contentEntries(): string[] {
	const m = getManifest();
	const routes = Object.keys(m.pages).map(displayRoute);
	return [...new Set(['', ...routes, ...listingFolders()])];
}

/** Natural sort, Quartz Explorer-style (numeric, case-insensitive). */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

let navCache: NavNode[] | undefined;

export function navTree(): NavNode[] {
	return (navCache ??= createContentModel(getManifest()).navTree());
}

export function folderListing(folder: string): FolderListing | undefined {
	return createContentModel(getManifest()).folderListing(folder);
}

/** All tags (case-sensitive) with page counts, alphabetical. */
export function tagIndex(): { tag: string; count: number }[] {
	const { tags } = getManifest();
	return Object.keys(tags)
		.sort((a, b) => collator.compare(a, b))
		.map((tag) => ({ tag, count: tags[tag].length }));
}

/** Pages for one tag (case-sensitive), newest first. */
export function tagPages(tag: string): ManifestPage[] | undefined {
	const m = getManifest();
	const slugs = m.tags[tag];
	if (!slugs) return undefined;
	return slugs
		.map((s) => m.pages[s])
		.filter((p): p is ManifestPage => !!p)
		.sort(
			(a, b) =>
				Date.parse(b.dates.modified) - Date.parse(a.dates.modified) ||
				collator.compare(a.title, b.title)
		);
}

function escapeXml(s: string): string {
	return s
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

function absoluteUrl(route: string): string {
	return route === '' ? `${site.url}/` : `${site.url}/${route}`;
}

/** RSS feed matching the live `/index.xml` shape: latest 10 by modified date. */
export function rssXml(): string {
	const m = getManifest();
	const items = Object.values(m.pages)
		.filter((page) => !page.locked)
		.sort((a, b) => Date.parse(b.dates.modified) - Date.parse(a.dates.modified))
		.slice(0, 10)
		.map((p) => {
			const url = absoluteUrl(displayRoute(p.slug));
			const description = p.description.replaceAll(']]>', ']]&gt;');
			return `<item>
    <title>${escapeXml(p.title)}</title>
    <link>${url}</link>
    <guid>${url}</guid>
    <description><![CDATA[ ${description} ]]></description>
    ${p.dates.published || p.dates.modified ? `<pubDate>${new Date(p.dates.published || p.dates.modified).toUTCString()}</pubDate>` : ''}
  </item>`;
		})
		.join('');
	return `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
    <channel>
      <title>${escapeXml(site.title)}</title>
      <link>${site.url}</link>
      <description>Last 10 notes on ${escapeXml(site.title)}</description>
      <generator>${site.url}</generator>
      ${items}
    </channel>
  </rss>`;
}

/** Sitemap matching the live `/sitemap.xml` shape: every page, ISO lastmod. */
export function sitemapXml(): string {
	const m = getManifest();
	const urls = Object.values(m.pages)
		.filter((page) => !page.locked)
		.map(
			(p) => `<url>
    <loc>${escapeXml(absoluteUrl(displayRoute(p.slug)))}</loc>
    ${p.dates.modified ? `<lastmod>${p.dates.modified}</lastmod>` : ''}
  </url>`
		)
		.join('');
	const folders = m.fileCourses
		? contentEntries()
				.filter((route) => !pageSlugForRoute(route))
				.map((route) => `<url><loc>${escapeXml(absoluteUrl(route))}</loc></url>`)
				.join('')
		: '';
	return `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}${folders}</urlset>`;
}
