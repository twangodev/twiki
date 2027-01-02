import type { Element, Root as HtmlRoot } from 'hast';
import type { Root as MarkdownRoot } from 'mdast';
import { defaultHandlers, toMdast } from 'hast-util-to-mdast';
import { toString as hastToString } from 'hast-util-to-string';
import { gfmToMarkdown } from 'mdast-util-gfm';
import { mathToMarkdown } from 'mdast-util-math';
import { toMarkdown } from 'mdast-util-to-markdown';

const literalContainers = new Set([
	'code',
	'datalist',
	'kbd',
	'listing',
	'plaintext',
	'pre',
	'samp',
	'select',
	'textarea',
	'tt',
	'var',
	'xmp'
]);

function clipboardElement(element: Element, inTable = false): Element {
	if (
		element.tagName === 'span' &&
		element.data?.texSource &&
		!element.properties.className?.includes('katex-error')
	)
		return { ...element, children: [{ type: 'text', value: '$' }] };
	if (literalContainers.has(element.tagName) || (inTable && element.tagName === 'table'))
		return element;

	let children: Element['children'] | undefined;
	for (let i = 0; i < element.children.length; i++) {
		const child = element.children[i];
		if (child.type !== 'element') continue;
		const projected = clipboardElement(child, inTable || element.tagName === 'table');
		if (projected === child) continue;
		children ??= element.children.slice();
		children[i] = projected;
	}
	return children ? { ...element, children } : element;
}

export function renderClipboardMarkdown(tree: HtmlRoot, title: string, sourceUrl: string) {
	const treeWithBaseUrl: HtmlRoot = {
		type: 'root',
		children: [{ type: 'element', tagName: 'base', properties: { href: sourceUrl }, children: [] }]
	};
	for (const child of tree.children)
		treeWithBaseUrl.children.push(child.type === 'element' ? clipboardElement(child) : child);

	const markdownTree = toMdast(treeWithBaseUrl, {
		nodeHandlers: { comment: () => undefined },
		handlers: {
			span: (state, element) => {
				const tex = element.data?.texSource;
				if (!tex) return state.all(element);
				return { type: tex.displayMode ? 'math' : 'inlineMath', value: tex.expression };
			},
			pre: (state, element) => {
				const code = element.children[0];
				if (element.data?.tikz) {
					return {
						type: 'code',
						lang: 'tikz',
						meta: element.data.tikz.alt,
						value: element.data.tikz.source
					};
				}
				if (code?.type === 'element' && code.properties.className?.includes('mermaid')) {
					return { type: 'code', lang: 'mermaid', value: hastToString(code).replace(/\n$/, '') };
				}
				return defaultHandlers.pre(state, element);
			}
		}
	}) as MarkdownRoot;
	const heading = markdownTree.children[0];
	if (heading?.type !== 'heading' || heading.depth !== 1)
		markdownTree.children.unshift({
			type: 'heading',
			depth: 1,
			children: [{ type: 'text', value: title }]
		});
	markdownTree.children.splice(1, 0, {
		type: 'paragraph',
		children: [
			{ type: 'text', value: 'Source: ' },
			{ type: 'link', url: sourceUrl, children: [{ type: 'text', value: sourceUrl }] }
		]
	});
	return toMarkdown(markdownTree, { extensions: [gfmToMarkdown(), mathToMarkdown()] });
}
