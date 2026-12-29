import { expect, test } from 'bun:test';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { visit } from 'unist-util-visit';
import type { FullSlug } from '../../tooling/lib/slug';
import { ofmReplacements, ofmTextTransform } from '../../tooling/lib/ofm';
import { remarkWikiLinks } from '../../src/lib/wikilink';

test('image dimensions require a separate field from the description', () => {
	const source = ofmTextTransform(`![[a.png|Figure 1.1]]
![[b.jpg|LC-3]]
![[c.svg|320]]
![[d.webp|Figure 2|640x480]]
![[e.avif|Figure 3]]
![[f.bmp|160x90]]
![[g.tiff|Scan]]`);
	const processor = unified()
		.use(remarkParse)
		.use(remarkWikiLinks)
		.use(() => ofmReplacements({ slug: 'index' as FullSlug, tags: [] }))
		.use(remarkRehype);
	const tree = processor.runSync(processor.parse(source));
	const images: unknown[] = [];
	visit(tree, 'element', ({ tagName, properties }) => {
		if (tagName === 'img') images.push([properties.alt, properties.width, properties.height]);
	});
	expect(images).toEqual([
		['Figure 1.1', 'auto', 'auto'],
		['LC-3', 'auto', 'auto'],
		['', '320', 'auto'],
		['Figure 2', '640', '480'],
		['Figure 3', 'auto', 'auto'],
		['', '160', '90']
	]);
});
