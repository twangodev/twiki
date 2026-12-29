import { expect, test } from 'bun:test';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import { visit } from 'unist-util-visit';
import type { FullSlug } from '../../tooling/lib/slug';
import { ofmReplacements, ofmTextTransform } from '../../tooling/lib/ofm';
import { remarkWikiLinks } from '../../src/lib/wikilink';

test('shared wikilink tokenizer keeps table aliases, heading and block refs, and code samples', () => {
	const source = ofmTextTransform(
		[
			'[[1]](./paper.pdf) [[2]][paper]',
			'',
			'```tikz',
			'diagram',
			'```',
			'',
			'[paper]: ./reference.pdf',
			'',
			'[[note#Heading One]]',
			'[[note#^block-id|Block]]',
			'[[#^block-id|Jump]]',
			'[[guide\\_plan|]] [[guide&amp;plan|A &amp; B]]',
			'`[[guide|]]`',
			'`[[note#Heading One]]`',
			'```md',
			'[[note#Heading One]]',
			'```',
			'| Link |',
			'| --- |',
			'| `x` [[note|Alias]] |',
			'| [[note#Heading One\\|Shown]] |'
		].join('\n'),
		new Map()
	);
	expect(source).toContain('`[[note#Heading One]]`');
	expect(source).toContain('```md\n[[note#Heading One]]\n```');
	const processor = unified()
		.use(remarkParse)
		.use(remarkGfm)
		.use(remarkWikiLinks)
		.use(() => ofmReplacements({ slug: 'index' as FullSlug, tags: [] }))
		.use(remarkRehype, { allowDangerousHtml: true })
		.use(rehypeRaw);
	const tree = processor.runSync(processor.parse(source));
	const links: { href: unknown; text: string }[] = [];
	const code: string[] = [];
	visit(tree, 'element', (node) => {
		if (node.tagName === 'a' && typeof node.properties.href === 'string') {
			const text = node.children
				.map((child) => (child.type === 'text' ? child.value : ''))
				.join('');
			links.push({ href: node.properties.href, text });
		}
		if (node.tagName === 'code') {
			const text = node.children
				.map((child) => (child.type === 'text' ? child.value : ''))
				.join('');
			if (text.includes('[[')) code.push(text);
		}
	});
	expect(links).toEqual([
		{ href: './paper.pdf', text: '[1]' },
		{ href: './reference.pdf', text: '[2]' },
		{ href: 'note#heading-one', text: 'Heading One' },
		{ href: 'note#block-id', text: 'Block' },
		{ href: '#block-id', text: 'Jump' },
		{ href: 'guide_plan', text: 'guide_plan' },
		{ href: 'guide&plan', text: 'A & B' },
		{ href: 'note', text: 'Alias' },
		{ href: 'note#heading-one', text: 'Shown' }
	]);
	expect(code).toEqual(['[[guide|]]', '[[note#Heading One]]', '[[note#Heading One]]\n']);
});
