import type { Element, Root } from 'hast';
import type { TreeNode } from '../../src/lib/types';

function leadingElement(parent: Root | Element) {
	const first = parent.children.find((child) => child.type !== 'text' || child.value.trim());
	return first?.type === 'element' ? first : undefined;
}

/** Read resolved destinations before transclusions can insert another author's lists. */
export function guideLinks(tree: Root): string[] {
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

/** A nested section orders its ancestor branches, without flattening the folder tree. */
export function applyReadingOrder(
	root: TreeNode,
	guides: Map<string, string[]>,
	generated: Map<string, string[]>,
	warn: (message: string) => void
) {
	function visit(node: TreeNode, inherited: string[]) {
		const prefix = node.slug ? node.slug + '/' : '';
		const index = prefix + 'index';
		const readme = prefix + 'README';
		const guide = guides.get(index) ?? guides.get(readme);
		const entries = guide ?? generated.get(index) ?? generated.get(readme) ?? inherited;
		const nested = new Map<string, string[]>();
		if (entries.length || guide) {
			const segments = new Set([
				...node.children.map((child) => child.name),
				...node.pages
					.filter((p) => p.slug !== index && p.slug !== readme)
					.map((p) => p.slug.slice(prefix.length))
			]);
			const order = new Set<string>();
			if (node.pages.some((p) => p.slug === readme)) order.add('README');
			for (const target of entries) {
				if (!target.startsWith(prefix)) continue;
				const [segment, ...rest] = target.slice(prefix.length).split('/');
				if (!segments.has(segment)) continue;
				if (
					guide &&
					rest.length &&
					!(rest.length === 1 && ['index', 'README', ''].includes(rest[0]))
				)
					continue;
				order.add(segment);
				if (!guide && rest.length && rest[0]) {
					const descendants = nested.get(segment) ?? [];
					descendants.push(target);
					nested.set(segment, descendants);
				}
			}
			node.readingOrder = [...order];
			if (guide) {
				const missing = [...segments].filter((segment) => !order.has(segment));
				if (missing.length)
					warn(
						(node.slug || '/') +
							': navOrder guide leaves these entries in default order: ' +
							missing.join(', ')
					);
			}
		}
		for (const child of node.children) visit(child, nested.get(child.name) ?? []);
	}
	visit(root, []);
}
