import type { ElementContent } from 'hast';
import { toText } from 'hast-util-to-text';

function containingElement(node: Node) {
	return node instanceof Element ? node : node.parentElement;
}

function formulaAt(node: Node) {
	const element = containingElement(node);
	return element?.closest('.katex-display') ?? element?.closest('.katex');
}

// A detached fragment's innerText loses paragraph breaks and table separators.
function textTree(node: Node): ElementContent {
	if (!(node instanceof Element))
		return { type: 'text', value: node instanceof Text ? node.data : '' };
	return {
		type: 'element',
		tagName: node.localName,
		properties: {},
		children: Array.from(node.childNodes, textTree)
	};
}

export function copyMath(event: ClipboardEvent) {
	const selection = window.getSelection();
	if (event.defaultPrevented || !event.clipboardData || !selection || selection.isCollapsed) return;
	if (selection.rangeCount !== 1) return;
	if (
		event.target instanceof HTMLElement &&
		(event.target.isContentEditable || event.target.matches('input, textarea'))
	)
		return;

	const range = selection.getRangeAt(0).cloneRange();
	if (!containingElement(range.commonAncestorContainer)?.closest('.prose')) return;

	const start = formulaAt(range.startContainer);
	const end = formulaAt(range.endContainer);
	if (start) range.setStartBefore(start);
	if (end) range.setEndAfter(end);

	const content = document.createElement('div');
	content.append(range.cloneContents());
	const sources = content.querySelectorAll(
		'.katex .katex-mathml annotation[encoding="application/x-tex"]'
	);
	if (!sources.length) return;

	for (const source of sources) {
		const tex = source.textContent?.trim();
		if (!tex) return;
		const display = source.closest('.katex-display');
		if (display) {
			const block = document.createElement('p');
			block.innerText = `$$\n${tex}\n$$`;
			display.replaceWith(block);
		} else {
			source.closest('.katex')!.replaceWith(`$${tex}$`);
		}
	}
	for (const hidden of content.querySelectorAll('[hidden], .hidden, .sr-only, script, style'))
		hidden.remove();

	event.clipboardData.setData('text/plain', toText(textTree(content)));
	event.clipboardData.setData('text/html', content.innerHTML);
	event.preventDefault();
}
