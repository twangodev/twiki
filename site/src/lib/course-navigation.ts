import Slugger from 'github-slugger';
import type { NavigationSettings } from '../../tooling/lib/project-schema';
import type { CollectionEntry, NavNode } from './types';

/** Explicit grouping also recognizes courses containing only an overview page. */
export function isCourse(node: NavNode, navigation: NavigationSettings): boolean {
	return (
		node.children.length > 0 ||
		(navigation.grouping.mode === 'patterns' &&
			navigation.grouping.groups.some(
				(group) =>
					group.courses?.includes(node.segment) ||
					(group.match && new RegExp(group.match).test(node.segment))
			))
	);
}

/** Semester conventions stay the default; custom groups never change course paths. */
export function courseLabel(
	node: Pick<NavNode, 'segment' | 'title'>,
	navigation: NavigationSettings
): string {
	if (navigation.mode === 'sections' || navigation.grouping.mode !== 'semester')
		return node.title === node.segment ? node.title.replace(/[-_]+/g, ' ') : node.title;
	return node.segment
		.replace(/^(sp|su|fa|wi)\d{2}-/, '')
		.replace(/([a-z])(\d)/, '$1 $2')
		.toUpperCase();
}

export function courseGroup(
	node: Pick<NavNode, 'segment'>,
	navigation: NavigationSettings
): { label: string; order: number } {
	const { grouping } = navigation;
	if (grouping.mode === 'none') return { label: '', order: 0 };
	if (grouping.mode === 'patterns') {
		const index = grouping.groups.findIndex(
			(group) =>
				group.courses?.includes(node.segment) ||
				(group.match && new RegExp(group.match).test(node.segment))
		);
		return index >= 0
			? { label: grouping.groups[index].label, order: index }
			: { label: grouping.fallback, order: grouping.groups.length };
	}
	const match = /^(sp|su|fa|wi)(\d{2})-/.exec(node.segment);
	return match
		? {
				label: `${{ sp: 'Spring', su: 'Summer', fa: 'Fall', wi: 'Winter' }[match[1]]} 20${match[2]}`,
				order: -(Number(match[2]) * 10 + ['wi', 'sp', 'su', 'fa'].indexOf(match[1]))
			}
		: {
				label: navigation.mode === 'sections' ? 'Documentation' : grouping.fallback,
				order: Infinity
			};
}

export function courseOffering(
	{ slug, title }: { slug: string; title: string },
	navigation: NavigationSettings
) {
	const name = /^(readme|index)$/i.test(title) ? '' : title;
	const node = { segment: slug, title: name || slug };
	const group = courseGroup(node, navigation);
	const heading = /^([A-Z][A-Z ]*\s\d{2,4}[A-Z]?):\s*(.+)$/.exec(name);
	const label =
		heading?.[1] ?? (group.order === Infinity && name ? name : courseLabel(node, navigation));
	return { slug, label, title: heading?.[2] ?? (label === name ? '' : name), group };
}

export function groupCourses<T extends Pick<NavNode, 'segment' | 'title'>>(
	courses: T[],
	navigation: NavigationSettings,
	query = ''
): [string, T[]][] {
	const needle = query.toLowerCase().trim();
	const entries = courses
		.map((node) => ({
			node,
			label: courseLabel(node, navigation),
			group: courseGroup(node, navigation)
		}))
		.filter(({ node, label, group }) =>
			`${label} ${group.label} ${node.title}`.toLowerCase().includes(needle)
		);
	entries.sort((a, b) => {
		const groupOrder = a.group.order === b.group.order ? 0 : a.group.order - b.group.order;
		return groupOrder || a.label.localeCompare(b.label, undefined, { numeric: true });
	});
	const groups = new Map<string, T[]>();
	for (const { node, group } of entries)
		groups.set(group.label, [...(groups.get(group.label) ?? []), node]);
	return [...groups];
}

export function collectionGroups(entries: CollectionEntry[]) {
	const groups = Map.groupBy(entries, (entry) => entry.group);
	if (groups.size < 2 || !groups.has(undefined)) return groups;
	let fallback = 'Other';
	for (let n = 2; groups.has(fallback); n++) fallback = 'Other ' + n;
	return new Map([...groups].map(([group, items]) => [group ?? fallback, items] as const));
}

/** Respect IDs already used by the authored body, including a single heading omitted from the TOC. */
export function groupHeadingIds(html: string, labels: Iterable<string | undefined>) {
	const slugger = new Slugger();
	for (const [, id] of html.matchAll(/\sid="([^"]+)"/g)) slugger.slug(id, true);
	const ids = new Map<string, string>();
	for (const label of labels)
		if (label && !ids.has(label)) ids.set(label, slugger.slug(label) || slugger.slug('group'));
	return ids;
}
