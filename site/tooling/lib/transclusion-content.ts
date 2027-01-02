import type { Element, ElementContent, Root } from 'hast';
import { SKIP } from 'unist-util-visit';
import type { TransclusionDependency } from './content-cache';
import { renderedContentHash } from './content-hash';
import { visitElements } from './visit-elements';

interface TransclusionSource {
	slug: string;
	frontmatter: { title?: string };
	blocks: Readonly<Record<string, Element>>;
	tree: Root;
}

type TransclusionContent =
	| { kind: 'missing-heading' }
	| { kind: 'missing-block' }
	| { kind: 'block'; children: ElementContent[] }
	| { kind: 'section'; children: ElementContent[] }
	| { kind: 'page'; title: string; children: ElementContent[] };

export function isTransclusion(node: Element) {
	const classes = node.properties.className;
	return node.tagName === 'blockquote' && Array.isArray(classes) && classes.includes('transclude');
}

export function isolateTransclusionAnchors(tree: Root) {
	const claimed = new Set<string>();
	let sequence = 0;

	function assignAnchors(scope: Root) {
		const embeds: Element[] = [];
		const links: Element[] = [];
		const renamed = new Map<string, string>();
		visitElements(scope, (node) => {
			if (isTransclusion(node)) {
				embeds.push(node);
				return SKIP;
			}
			const { id, href } = node.properties;
			if (typeof href === 'string' && href.startsWith('#')) links.push(node);
			if (typeof id !== 'string') return;
			let anchor = id;
			if (scope !== tree && claimed.has(id)) {
				do anchor = `embed-${++sequence}-${id}`;
				while (claimed.has(anchor));
				renamed.set(id, anchor);
				node.properties.id = anchor;
			}
			claimed.add(anchor);
		});
		for (const link of links) {
			const anchor = renamed.get(String(link.properties.href).slice(1));
			if (anchor) link.properties.href = '#' + anchor;
		}
		for (const embed of embeds) assignAnchors({ type: 'root', children: embed.children });
	}

	assignAnchors(tree);
}

export function directTranscludes(tree: Root) {
	const references: TransclusionDependency[] = [];
	visitElements(tree, (node) => {
		if (!isTransclusion(node)) return;
		const anchor = node.children[0];
		const target = anchor?.type === 'element' && anchor.properties['data-slug'];
		if (typeof target !== 'string') return;
		const selector = node.properties.dataBlock;
		references.push(typeof selector === 'string' ? { target, selector } : { target });
	});
	return references;
}

export function hasTranscludes(tree: Root) {
	let found = false;
	visitElements(tree, (node) => {
		if (isTransclusion(node)) found = true;
	});
	return found;
}

function selectBlock(block: Element | undefined): TransclusionContent {
	if (!block) return { kind: 'missing-block' };
	if (block.tagName !== 'li') return { kind: 'block', children: [block] };
	const list: Element = { type: 'element', tagName: 'ul', properties: {}, children: [block] };
	return { kind: 'block', children: [list] };
}

function selectSection(children: ElementContent[], headingId: string): TransclusionContent {
	let heading: { index: number; depth: number } | undefined;
	let end: number | undefined;
	for (const [index, child] of children.entries()) {
		if (child.type !== 'element' || !/h[1-6]/.test(child.tagName)) continue;
		const depth = Number(child.tagName.slice(1));
		if (!heading) {
			if (child.properties?.id === headingId) heading = { index, depth };
		} else if (depth <= heading.depth) {
			end = index;
			break;
		}
	}
	if (!heading) return { kind: 'missing-heading' };
	return { kind: 'section', children: children.slice(heading.index, end) };
}

export function selectTransclusion(
	page: TransclusionSource,
	selector?: string
): TransclusionContent {
	if (selector?.startsWith('#^')) return selectBlock(page.blocks?.[selector.slice(2)]);
	const children = page.tree.children as ElementContent[];
	if (selector?.startsWith('#')) return selectSection(children, selector.slice(1));
	return {
		kind: 'page',
		title: page.frontmatter?.title ?? `Transclude of ${page.slug}`,
		children
	};
}

function flatSelectionHash(content: TransclusionContent) {
	if ('children' in content && hasTranscludes({ type: 'root', children: content.children })) return;
	return renderedContentHash(content);
}

export function transclusionFingerprints() {
	const selections = new WeakMap<TransclusionSource, Map<string, string | undefined>>();
	return (page: TransclusionSource, selector = '') => {
		let hashes = selections.get(page);
		if (!hashes) {
			hashes = new Map();
			selections.set(page, hashes);
		}
		if (!hashes.has(selector)) {
			hashes.set(selector, flatSelectionHash(selectTransclusion(page, selector)));
		}
		return hashes.get(selector);
	};
}
