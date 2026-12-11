import { posix } from 'node:path';
import type { GraphNode, ManifestPage } from '../types';

export function graphNodeForPage(page: ManifestPage, id: string): GraphNode {
	const sourceFolder = posix.dirname(page.relativePath);
	const routeFolder = posix.dirname(page.slug);
	const node: GraphNode = { id, title: page.title, tags: page.tags };
	if (sourceFolder !== routeFolder) node.folder = sourceFolder;
	return node;
}
