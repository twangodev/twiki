import type { FolderTreeNode } from './folder-layout';

export interface FolderInspection {
	selected: FolderTreeNode;
	pathToRoot: FolderTreeNode[];
	branchFolders: FolderTreeNode[];
	directNotes: FolderTreeNode[];
}

export function inspectFolderTree(
	selected: FolderTreeNode,
	parents: ReadonlyMap<FolderTreeNode, FolderTreeNode>,
	children: ReadonlyMap<FolderTreeNode, readonly FolderTreeNode[]>
): FolderInspection {
	const pathToRoot: FolderTreeNode[] = [];
	for (let node: FolderTreeNode | undefined = selected; node; node = parents.get(node)) {
		pathToRoot.push(node);
	}

	const directChildren = children.get(selected) ?? [];
	const directNotes = directChildren.filter((child) => child.kind === 'note');
	const branchFolders = directChildren.filter((child) => child.kind === 'folder');
	if (selected.kind === 'folder') {
		for (let nextFolder = 0; nextFolder < branchFolders.length; nextFolder++) {
			for (const child of children.get(branchFolders[nextFolder]) ?? []) {
				if (child.kind === 'folder') branchFolders.push(child);
			}
		}
	}

	return { selected, pathToRoot, branchFolders, directNotes };
}
