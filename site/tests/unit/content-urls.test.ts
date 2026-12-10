import { expect, test } from 'bun:test';
import type { Element, Root } from 'hast';
import { contentAssetPaths, rewriteContentUrls } from '../../tooling/lib/content-urls';
import type { FullSlug } from '../../tooling/lib/slug';

const assets = contentAssetPaths([
	{ rel: 'course/assets/fossil.html', slug: 'course/assets/fossil' as FullSlug },
	{ rel: 'course/demo/index.html', slug: 'course/demo/index' as FullSlug },
	{ rel: 'course/assets/café.html', slug: 'course/assets/café' as FullSlug },
	{ rel: 'course/assets/image.png', slug: 'course/assets/image.png' as FullSlug }
]);

function rewrite(value: string, attribute: 'href' | 'src', slug = 'course/labs/lab-11') {
	const node: Element = {
		type: 'element',
		tagName: attribute === 'href' ? 'a' : 'img',
		properties: { [attribute]: value },
		children: []
	};
	const tree: Root = { type: 'root', children: [node] };
	rewriteContentUrls(tree, slug as FullSlug, assets);
	return node.properties;
}

function resolve(value: string, attribute: 'href' | 'src' = 'href', slug?: string) {
	return rewrite(value, attribute, slug)[attribute];
}

test('HTML assets use their static filenames, preserving queries and fragments', () => {
	expect(resolve('../assets/fossil?view=1#details')).toBe(
		'/course/assets/fossil.html?view=1#details'
	);
	expect(resolve('/course/assets/fossil', 'src')).toBe('/course/assets/fossil.html');
	expect(resolve('../demo/')).toBe('/course/demo/index.html');
	expect(resolve('../assets/caf%C3%A9')).toBe('/course/assets/caf%C3%A9.html');
	expect(resolve('../assets/fossil.html')).toBe('/course/assets/fossil.html');
});

test('ordinary pages, missing targets and non-HTML assets keep their routes', () => {
	expect(resolve('../lecture?mode=print#notes')).toBe('/course/lecture?mode=print#notes');
	expect(resolve('../missing')).toBe('/course/missing');
	expect(resolve('../assets/image.png', 'src')).toBe('/course/assets/image.png');
	expect(resolve('../../course/lecture', 'href', 'course/labs/index')).toBe('/course/lecture');
});

test('only attachment links opt into document navigation', () => {
	const reload = 'data-sveltekit-reload';
	for (const href of [
		'../assets/fossil?view=1#details',
		'../assets/fossil.html',
		'../assets/image.png'
	])
		expect(rewrite(href, 'href')[reload]).toBe('');
	for (const href of [
		'../lecture.v1',
		'../assets/missing.png',
		'#heading',
		'//other.test/image.png'
	])
		expect(rewrite(href, 'href')[reload]).toBeUndefined();
	expect(rewrite('../assets/image.png', 'src')[reload]).toBeUndefined();
});

test('external URLs and same-page anchors are preserved', () => {
	for (const value of [
		'https://other.test/course/assets/fossil',
		'//other.test/image.png',
		'#heading',
		'mailto:a@example.com',
		'data:image/png;base64,abc'
	])
		expect(resolve(value)).toBe(value);
});
