import { visitElements } from './visit-elements';
import type { Root } from 'hast';
import { simplifySlug, stripSlashes, type FullSlug } from './slug';

export function contentAssetPaths(assets: { rel: string; slug: FullSlug }[]): Map<string, string> {
	const paths = new Map<string, string>();
	for (const { rel, slug } of assets) {
		const isHtml = rel.toLowerCase().endsWith('.html');
		const filename = isHtml ? `/${slug}.html` : `/${slug}`;
		if (!paths.has(filename)) paths.set(filename, filename);
		if (isHtml) paths.set(`/${stripSlashes(simplifySlug(slug))}`, filename);
	}
	return paths;
}

function isLocalContentUrl(value: string): boolean {
	return !(
		/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(value) ||
		value.startsWith('//') ||
		value.startsWith('#')
	);
}

export function resolveContentUrl(
	value: string,
	pageUrl: URL,
	assetPaths: ReadonlyMap<string, string>
): string {
	return resolveContentTarget(value, pageUrl, assetPaths).href;
}

function resolveContentTarget(
	value: string,
	pageUrl: URL,
	assetPaths: ReadonlyMap<string, string>
) {
	if (!isLocalContentUrl(value)) return { href: value, isAsset: false };

	const url = new URL(value, pageUrl);
	const route = url.pathname.replace(/\/$/, '') || '/';
	const decodedRoute = decodeURIComponent(route);
	const assetPath = assetPaths.get(decodedRoute);
	const pathname =
		assetPath && assetPath !== decodedRoute
			? assetPath.split('/').map(encodeURIComponent).join('/')
			: route;
	return { href: pathname + url.search + url.hash, isAsset: assetPath !== undefined };
}

export function rewriteContentUrls(
	tree: Root,
	slug: FullSlug,
	assetPaths: ReadonlyMap<string, string>
) {
	const pagePath = stripSlashes(simplifySlug(slug), true);
	const pageUrl = new URL(`/${pagePath}`, 'https://content.invalid');

	visitElements(tree, (node) => {
		for (const attribute of ['href', 'src']) {
			const value = node.properties[attribute];
			if (typeof value !== 'string') continue;
			const { href, isAsset } = resolveContentTarget(value, pageUrl, assetPaths);
			node.properties[attribute] = href;
			if (isAsset && attribute === 'href' && node.tagName === 'a')
				node.properties['data-sveltekit-reload'] = '';
		}
	});
}
