import type { Element, ElementContent, Root } from 'hast';
import { contentHash, type TransclusionDependency } from './content-cache';
import type { LinkLookup } from './link-lookups';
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

function withoutSourceLocations(key: string, value: unknown) {
	if (!value || typeof value !== 'object') return value;
	if (key === 'position' && 'start' in value && 'end' in value) return;
	if (key === 'tikz' && 'location' in value && 'source' in value) {
		const { location: _location, ...diagram } = value;
		return diagram;
	}
	return value;
}

function transclusionContentHash(content: TransclusionContent | [string, Root]) {
	return contentHash(JSON.stringify(content, withoutSourceLocations));
}

export function resolvedBodyKey(parseKey: string, inputs: Root | LinkLookup[]) {
	return Array.isArray(inputs)
		? contentHash(JSON.stringify([parseKey, inputs]))
		: transclusionContentHash([parseKey, inputs]);
}

function flatSelectionHash(content: TransclusionContent) {
	if ('children' in content && hasTranscludes({ type: 'root', children: content.children })) return;
	return transclusionContentHash(content);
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
