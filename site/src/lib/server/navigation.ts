import type { NavigationSettings } from '../../../tooling/lib/project-schema';
import { isCourse } from '../course-navigation';
import type { NavNode } from '../types';

type PageLink = { title: string; route: string };

export interface NavigationView {
	courses: (PageLink & { segment: string })[];
	workspaceLinks: (PageLink & { segment: string })[];
	course?: NavNode;
	previousPage?: PageLink;
	nextPage?: PageLink;
}

function normalizeRoute(route: string) {
	const path = route.startsWith('/') ? route : `/${route}`;
	return path.replace(/\/$/, '') || '/';
}

export function navigationForRoute(
	nav: NavNode[],
	pathname: string,
	settings: NavigationSettings
): NavigationView {
	const route = normalizeRoute(pathname);
	const segment = decodeURI(route).split('/')[1];
	const courses: NavigationView['courses'] = [];
	const workspaceLinks: NavigationView['workspaceLinks'] = [];
	let course: NavNode | undefined;
	for (const node of nav) {
		if (isCourse(node, settings)) {
			const overview = node.children.find((child) => ['README', 'index'].includes(child.segment));
			courses.push({
				title: node.title,
				segment: node.segment,
				route: overview?.route ?? node.route ?? '/'
			});
			if (node.segment === segment) course = node;
		} else if (node.route) {
			workspaceLinks.push({ title: node.title, segment: node.segment, route: node.route });
		}
	}

	const pages = new Map<string, PageLink>();
	function visit(node: NavNode) {
		if (node.route) {
			const path = normalizeRoute(node.route);
			if (!pages.has(path)) pages.set(path, { title: node.title, route: path });
		}
		for (const child of node.children) visit(child);
	}
	for (const node of nav) visit(node);
	const ordered = [...pages.values()];
	const position = ordered.findIndex((page) => page.route === route);

	return {
		courses,
		workspaceLinks,
		course,
		previousPage: position > 0 ? ordered[position - 1] : undefined,
		nextPage: position >= 0 && position + 1 < ordered.length ? ordered[position + 1] : undefined
	};
}
