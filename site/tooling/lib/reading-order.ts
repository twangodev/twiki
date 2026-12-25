import type { Element, Root } from 'hast';
import type { TreeNode } from '../../src/lib/types';

function leadingElement(parent: Element) {
	const first = parent.children.find((child) => child.type !== 'text' || child.value.trim());
	return first?.type === 'element' ? first : undefined;
}

export function guideLinkTargets(tree: Root): string[] {
	const links = new Set<string>();
	for (const list of tree.children) {
		if (list.type !== 'element' || !['ol', 'ul'].includes(list.tagName)) continue;
		for (const item of list.children) {
			if (item.type !== 'element' || item.tagName !== 'li') continue;
			let link = leadingElement(item);
			while (link && ['p', 'strong', 'em'].includes(link.tagName)) link = leadingElement(link);
			if (link?.tagName !== 'a') continue;
			const { href, 'data-slug': slug } = link.properties;
			if (typeof slug === 'string' && typeof href === 'string' && !href.includes('#'))
				links.add(slug);
		}
	}
	return [...links];
}

function guideOrder(node: TreeNode, targets: string[], warn: (message: string) => void) {
	const unlisted = new Set([
		...node.children.map((folder) => folder.slug),
		...node.pages.map((page) => page.slug).filter((slug) => !/(^|\/)(index|README)$/.test(slug))
	]);
	const order: string[] = [];
	for (const target of targets) {
		const child = target.replace(/\/(index|README)?$/, '');
		if (unlisted.delete(child)) order.push(child.split('/').pop()!);
	}
	if (unlisted.size)
		warn(
			`${node.slug || '/'}: navOrder guide leaves these entries in default order: ${[...unlisted].join(', ')}`
		);
	return order;
}

export function applyReadingOrder(
	root: TreeNode,
	guides: Map<string, string[]>,
	indexOrders: Map<string, string[]>,
	warn: (message: string) => void
) {
	function visit(node: TreeNode, inherited: string[] = []) {
		const prefix = node.slug ? node.slug + '/' : '';
		const index = prefix + 'index';
		const readme = prefix + 'README';
		const guide = guides.get(index) ?? guides.get(readme);
		const targets = indexOrders.get(index) ?? indexOrders.get(readme) ?? inherited;
		const sections = Map.groupBy(
			guide ? [] : targets,
			(slug) => slug.slice(prefix.length).split('/', 1)[0]
		);
		if (guide || sections.size) {
			const order = guide ? guideOrder(node, guide, warn) : [...sections.keys()];
			if (node.pages.some((page) => page.slug === readme)) order.unshift('README');
			node.readingOrder = order;
		}
		for (const child of node.children) {
			const descendants = sections
				.get(child.name)
				?.filter((slug) => slug !== child.slug + '/' && slug !== child.slug + '/README');
			visit(child, descendants);
		}
	}
	visit(root);
}
