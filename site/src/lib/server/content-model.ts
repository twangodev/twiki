import type {
	ContentManifest,
	FolderEntry,
	FolderListing,
	ManifestPage,
	NavNode,
	PageDoc,
	TreeNode
} from '../types';
import { site } from '../config';

export function isLockedPageOutline(page: PageDoc): boolean {
	return Boolean(
		page.locked &&
		!page.html &&
		!page.markdown &&
		!page.clipboardMarkdown &&
		!page.description &&
		page.properties === undefined &&
		page.recap === undefined &&
		page.sources === undefined &&
		page.listing === undefined &&
		page.navTitle === undefined &&
		page.logo === undefined &&
		page.catalog === undefined
	);
}

export function createContentModel(manifest: ContentManifest) {
	/**
	 * Canonical slug → display route (no leading/trailing slash; `''` = home).
	 * Trailing `index` segments are trimmed from URLs.
	 */
	function displayRoute(slug: string): string {
		if (slug === 'index') return '';
		if (slug.endsWith('/index')) return slug.slice(0, -'/index'.length);
		return slug;
	}

	/** Display route → canonical page slug, or undefined if no page lives there. */
	function pageSlugForRoute(route: string): string | undefined {
		const { pages } = manifest;
		if (route === '') return Object.hasOwn(pages, 'index') ? 'index' : undefined;
		if (Object.hasOwn(pages, route) && !route.endsWith('/index')) return route;
		if (Object.hasOwn(pages, `${route}/index`)) return `${route}/index`;
		// A literal `…/index` URL is not canonical (the live site never emits it).
		return undefined;
	}

	function isLockedRoute(route: string) {
		const slug = pageSlugForRoute(route);
		return slug !== undefined && manifest.pages[slug].locked === true;
	}

	/** Folders that have no index page and therefore get a generated listing. */
	function listingFolders(): string[] {
		return manifest.folders.filter(
			(f) => !Object.hasOwn(manifest.pages, `${f}/index`) && !Object.hasOwn(manifest.pages, f)
		);
	}

	/**
	 * Every route served by the catch-all `[...slug]` page route:
	 * all page display routes (including `''` = home) + generated folder listings.
	 * Tag routes live under `src/routes/tags/` and are not included here.
	 */
	function contentEntries(): string[] {
		const routes = Object.keys(manifest.pages).map(displayRoute);
		return [...new Set(['', ...routes, ...listingFolders()])];
	}

	/** Natural sort, Quartz Explorer-style (numeric, case-insensitive). */
	const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

	function findTreeNode(folder: string): TreeNode | undefined {
		let node: TreeNode | undefined = manifest.tree;
		if (folder === '') return node;
		for (const segment of folder.split('/')) {
			node = node?.children.find((c) => c.name === segment);
			if (!node) return undefined;
		}
		return node;
	}

	function inReadingOrder<T extends { route?: string }>(node: TreeNode, entries: T[]) {
		if (!node.readingOrder) return entries;
		const positions = new Map(node.readingOrder.map((name, i) => [name, i]));
		const prefix = node.slug ? `/${node.slug}/` : '/';
		function rank(entry: T) {
			const name = entry.route?.slice(prefix.length).split('/', 1)[0];
			return positions.get(name ?? '') ?? positions.size;
		}
		return entries.sort((a, b) => rank(a) - rank(b));
	}

	function manifestPageLink(slug: string, title: string) {
		const page = manifest.pages[slug];
		return {
			title: page?.navTitle ?? title,
			route: '/' + displayRoute(slug),
			locked: page?.locked,
			logo: page?.locked ? undefined : page?.logo
		};
	}

	function folderLink(parent: TreeNode, folder: TreeNode) {
		const listed = parent.slug && parent.readingOrder?.includes(folder.name);
		const slug = pageSlugForRoute(folder.slug) ?? (listed ? `${folder.slug}/README` : undefined);
		const page = slug ? manifest.pages[slug] : undefined;
		if (!page) return { title: folder.name, route: '/' + folder.slug };
		const title = listed && page.title !== 'README' ? page.title : folder.name;
		return manifestPageLink(page.slug, title);
	}

	function childPages(node: TreeNode) {
		const indexSlug = node.slug ? node.slug + '/index' : 'index';
		return node.pages.filter((page) => page.slug !== indexSlug);
	}

	function childrenOf(node: TreeNode): NavNode[] {
		const folders = node.children
			.map((child): NavNode => {
				const link = folderLink(node, child);
				return {
					...link,
					hasIndexPage: manifest.pages[child.slug + '/index'] ? true : undefined,
					hasReadingOrder: child.readingOrder ? true : undefined,
					segment: child.name,
					children: childrenOf(child).filter((entry) => entry.route !== link.route)
				};
			})
			.sort((a, b) => collator.compare(a.title, b.title));
		const pages = childPages(node)
			.map((p): NavNode => ({
				...manifestPageLink(p.slug, p.title),
				children: [],
				segment: p.slug.split('/').pop() ?? p.slug
			}))
			.sort((a, b) => collator.compare(a.title, b.title));
		return inReadingOrder(node, [...folders, ...pages]);
	}

	let navCache: NavNode[] | undefined;

	function navTree(): NavNode[] {
		return (navCache ??= childrenOf(manifest.tree));
	}

	function countPages(node: TreeNode): number {
		return node.pages.length + node.children.reduce((n, c) => n + countPages(c), 0);
	}

	/** Listing data for a folder without its own index page. */
	function folderListing(folder: string): FolderListing | undefined {
		if (folder !== '' && !manifest.folders.includes(folder)) return undefined;
		const node = findTreeNode(folder);
		if (!node) return undefined;
		const subfolders: FolderEntry[] = node.children
			.map((child) => ({ ...folderLink(node, child), isFolder: true }))
			.sort((a, b) => collator.compare(a.title, b.title));
		const pages: FolderEntry[] = childPages(node)
			.map((p) => ({
				...manifestPageLink(p.slug, p.title),
				isFolder: false,
				modified: manifest.pages[p.slug]?.dates.modified
			}))
			// Quartz folder pages list by date (newest first), then alphabetical.
			.sort(
				(a, b) =>
					Date.parse(b.modified ?? '0') - Date.parse(a.modified ?? '0') ||
					collator.compare(a.title, b.title)
			);
		return {
			folder,
			name: folder === '' ? site.name : (folder.split('/').pop() ?? folder),
			entries: [
				...inReadingOrder(node, [...subfolders, ...pages]),
				...(manifest.fileCourses?.includes(folder)
					? [{ title: 'Files', route: `/${folder}/files`, isFolder: true }]
					: [])
			],
			pageCount: countPages(node)
		};
	}

	/** All tags (case-sensitive) with page counts, alphabetical. */
	function tagIndex(): { tag: string; count: number }[] {
		const { tags } = manifest;
		return Object.keys(tags)
			.sort((a, b) => collator.compare(a, b))
			.map((tag) => ({ tag, count: tags[tag].length }));
	}

	/** Pages for one tag (case-sensitive), newest first. */
	function tagPages(tag: string): ManifestPage[] | undefined {
		const slugs = manifest.tags[tag];
		if (!slugs) return undefined;
		return slugs
			.map((s) => manifest.pages[s])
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
	function rssXml(): string {
		const items = Object.values(manifest.pages)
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
	function sitemapXml(): string {
		const urls = Object.values(manifest.pages)
			.filter((page) => !page.locked)
			.map(
				(p) => `<url>
    <loc>${escapeXml(absoluteUrl(displayRoute(p.slug)))}</loc>
    ${p.dates.modified ? `<lastmod>${p.dates.modified}</lastmod>` : ''}
  </url>`
			)
			.join('');
		const folders = manifest.fileCourses
			? contentEntries()
					.filter((route) => !pageSlugForRoute(route))
					.map((route) => `<url><loc>${escapeXml(absoluteUrl(route))}</loc></url>`)
					.join('')
			: '';
		return `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}${folders}</urlset>`;
	}

	return {
		displayRoute,
		pageSlugForRoute,
		isLockedRoute,
		hasLockedPages: Object.values(manifest.pages).some((page) => page.locked),
		listingFolders,
		contentEntries,
		navTree,
		folderListing,
		tagIndex,
		tagPages,
		rssXml,
		sitemapXml
	};
}
