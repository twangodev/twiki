import { expect, test } from 'bun:test';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import remarkSmartypants from 'remark-smartypants';
import rehypeRaw from 'rehype-raw';
import { visit } from 'unist-util-visit';
import { toString } from 'hast-util-to-string';
import type { Element, Root } from 'hast';
import type { FullSlug } from '../../tooling/lib/slug';
import {
	type OfmFileData,
	ofmBlockReferences,
	ofmCallouts,
	ofmReplacements,
	ofmTextTransform,
	ofmVideoEmbed
} from '../../tooling/lib/ofm';
import { remarkWikiLinks } from '../../src/lib/wikilink';

test('OFM highlights, media, and transclusion aliases keep markup characters as text', () => {
	const data: OfmFileData = { slug: 'index' as FullSlug, tags: [], blocks: {} };
	const source = ofmTextTransform(`==a<b & "c"== and ==foo -> bar==

![[plain]]

![[note|foo" onclick="alert(1)]]

![](foo"bar.mp4)

[[page|A < B & C]]

para ^blockid

> [!note] Title & ==x<y==
> body "quotes"
`);
	const processor = unified()
		.use(remarkParse)
		.use(remarkGfm)
		.use(remarkWikiLinks)
		.use(() => ofmReplacements(data))
		.use(() => ofmVideoEmbed())
		.use(() => ofmCallouts())
		.use(remarkSmartypants)
		.use(remarkRehype, { allowDangerousHtml: true })
		.use(rehypeRaw)
		.use(() => ofmBlockReferences(data));
	const tree = processor.runSync(processor.parse(source)) as Root;
	const highlights: string[] = [];
	const aliases: string[] = [];
	const media: string[] = [];
	visit(tree, 'element', (node: Element) => {
		const { className, dataEmbedAlias, src } = node.properties;
		if (Array.isArray(className) && className.includes('text-highlight'))
			highlights.push(toString(node));
		if (typeof src === 'string') media.push(src);
		if (typeof dataEmbedAlias === 'string') aliases.push(dataEmbedAlias);
		expect(node.properties).not.toHaveProperty('onClick');
	});

	expect(highlights).toEqual(['a<b & "c"', 'foo -> bar', 'x<y']);
	expect(aliases).toEqual(['foo" onclick="alert(1)']);
	expect(media).toEqual(['foo"bar.mp4']);
	expect(toString(tree)).toContain('A < B & C');
	expect(data.blocks?.blockid).toBeDefined();
});
