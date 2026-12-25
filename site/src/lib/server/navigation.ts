import type { NavigationSettings } from '../../../tooling/lib/project-schema';
import { isCourse } from '../course-navigation';
import type { NavNode } from '../types';

type PageLink = { title: string; route: string };

export interface NavigationView {
	courses: (PageLink & { segment: string; locked?: boolean })[];
	workspaceLinks: (PageLink & { segment: string })[];
	course?: NavNode;
	previousPage?: PageLink;
	nextPage?: PageLink;
}

function normalizeRoute(route: string) {
	const path = route.startsWith('/') ? route : `/${route}`;
	return path.replace(/\/$/, '') || '/';
}

function courseOverview(node: NavNode, includeIndex: boolean) {
	const overview = node.children.find(({ segment }) => segment === 'README' || segment === 'index');
	if (overview) return overview;
	if (!node.children.length || (includeIndex && node.hasIndexPage))
		return { ...node, segment: 'index', children: [] };
}

export function navigationForRoute(
	nav: NavNode[],
	pathname: string,
	settings: NavigationSettings
): NavigationView {
	const route = normalizeRoute(pathname);
	const decoded = decodeURI(route);
	const segment = decoded.split('/')[1];
	const courses: NavigationView['courses'] = [];
	const workspaceLinks: NavigationView['workspaceLinks'] = [];
	const coursePager = settings.pager === 'course';
	const active = nav.find((node) => node.segment === segment && isCourse(node, settings));
	let course: NavNode | undefined;
	const pages = new Map<string, PageLink>();

	function visit(node: NavNode) {
		if (node.route) {
			const path = normalizeRoute(node.route);
			if (!pages.has(path)) pages.set(path, { title: node.title, route: path });
		}
		for (const child of node.children) visit(child);
	}

	for (const node of nav) {
		if (!isCourse(node, settings)) {
			if (node.route)
				workspaceLinks.push({ title: node.title, segment: node.segment, route: node.route });
			if (!coursePager || !active) visit(node);
			continue;
		}

		const overviewFirst = coursePager || settings.order === 'index' || !!node.hasReadingOrder;
		const overview = courseOverview(node, overviewFirst);
		courses.push({
			title: node.title,
			segment: node.segment,
			route: overview?.route ?? node.route ?? '/',
			locked: (overview ?? node).locked
		});
		if (coursePager && node !== active) continue;

		const children = overview
			? [overview, ...node.children.filter((child) => child !== overview)]
			: node.children;
		if (node === active) course = { ...node, children };
		if (overviewFirst && overview) {
			for (const child of children) visit(child);
		} else visit(node);
	}
	const ordered = [...pages.values()];
	const position = ordered.findIndex((page) => page.route === route || page.route === decoded);

	return {
		courses,
		workspaceLinks,
		course,
		previousPage: position > 0 ? ordered[position - 1] : undefined,
		nextPage: position >= 0 && position + 1 < ordered.length ? ordered[position + 1] : undefined
	};
}
