import type { FolderTreeNode } from './folder-layout';

export interface FolderInspection {
	selected: FolderTreeNode;
	parent?: FolderTreeNode;
	directChildren: readonly FolderTreeNode[];
}

export function inspectFolderTree(
	selected: FolderTreeNode,
	parents: ReadonlyMap<FolderTreeNode, FolderTreeNode>,
	children: ReadonlyMap<FolderTreeNode, readonly FolderTreeNode[]>
): FolderInspection {
	return {
		selected,
		parent: parents.get(selected),
		directChildren: children.get(selected) ?? []
	};
}
