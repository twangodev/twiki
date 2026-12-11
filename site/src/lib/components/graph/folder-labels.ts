import type { FolderInspection } from './folder-inspection';
import type { FolderTreeNode } from './folder-layout';
import type { FolderZoomDetail } from './folder-zoom';

interface ScreenPoint {
	x: number;
	y: number;
}

interface LabelViewport {
	width: number;
	height: number;
	project: (node: FolderTreeNode) => ScreenPoint;
}

interface LabelBounds {
	left: number;
	top: number;
	width: number;
	height: number;
}

function overviewFolderOrder(
	nodes: readonly FolderTreeNode[],
	children: ReadonlyMap<FolderTreeNode, readonly FolderTreeNode[]>
) {
	const folders = nodes.filter((node) => node.kind !== 'note').sort((a, b) => a.depth - b.depth);
	const byChildCount = folders
		.filter((node) => node.depth > 1 && node.label)
		.sort((a, b) => (children.get(b)?.length ?? 0) - (children.get(a)?.length ?? 0));
	const nextRoundByBranch = new Map<string, number>();
	const rounds: FolderTreeNode[][] = [];
	for (const folder of byChildCount) {
		const round = nextRoundByBranch.get(folder.branch) ?? 0;
		(rounds[round] ??= []).push(folder);
		nextRoundByBranch.set(folder.branch, round + 1);
	}
	return [...folders.filter((node) => node.depth <= 1), ...rounds.flat()];
}

function labelCandidates(
	context: FolderTreeNode[],
	inspection: FolderInspection | undefined,
	detail: FolderZoomDetail
) {
	if (!inspection) return context;
	const inspected = [
		...inspection.pathToRoot,
		...inspection.branchFolders,
		...(detail.showNoteLabels ? inspection.directNotes : [])
	];
	return detail.zoomedIn ? [...new Set([...inspected, ...context])] : inspected;
}

function placeLabel(
	anchor: ScreenPoint,
	text: string,
	fontSize: number,
	selected: boolean,
	topLevel: boolean,
	viewport: LabelViewport,
	occupied: LabelBounds[]
): LabelBounds | undefined {
	const width = Math.min(viewport.width - 8, text.length * fontSize * 0.59 + 6);
	const height = fontSize + 4;
	const left = Math.min(Math.max(4, anchor.x - width / 2), viewport.width - 4 - width);
	const above = anchor.y - height - 4;
	const offsets = selected || topLevel ? [0, height + 9, -height, 2 * height + 9] : [0, height + 9];
	for (const offset of offsets) {
		const top = above + offset;
		if (top < 0 || top + height > viewport.height) continue;
		const overlaps = occupied.some(
			(box) =>
				left < box.left + box.width &&
				left + width > box.left &&
				top < box.top + box.height &&
				top + height > box.top
		);
		if (!overlaps) return { left, top, width, height };
	}
	if (selected)
		return { left, top: Math.max(0, Math.min(viewport.height - height, above)), width, height };
}

export function createFolderLabelRenderer(
	layer: SVGGElement,
	nodes: readonly FolderTreeNode[],
	children: ReadonlyMap<FolderTreeNode, readonly FolderTreeNode[]>,
	nameOf: (node: FolderTreeNode) => string,
	branchColor: (node: FolderTreeNode) => string
) {
	const folders = overviewFolderOrder(nodes, children);
	const foldersAndNotes = [...folders, ...nodes.filter((node) => node.kind === 'note')];

	return function renderLabels(
		inspection: FolderInspection | undefined,
		detail: FolderZoomDetail,
		viewport: LabelViewport
	) {
		const candidates = labelCandidates(
			detail.showNoteLabels ? foldersAndNotes : folders,
			inspection,
			detail
		);
		const fragment = document.createDocumentFragment();
		const occupied: LabelBounds[] = [];
		const noteLabelAnchors: ScreenPoint[] = [];
		const subfolderLimit = inspection ? Infinity : detail.subfolderLabelLimit;
		let namedSubfolders = 0;

		for (const node of candidates) {
			const selected = node === inspection?.selected;
			const subfolder = node.kind === 'folder' && node.depth > 1;
			if (subfolder && namedSubfolders >= subfolderLimit) continue;
			const anchor = viewport.project(node);
			if (anchor.x < 0 || anchor.y < 0 || anchor.x > viewport.width || anchor.y > viewport.height)
				continue;
			const text = selected && node.kind === 'folder' ? node.id : nameOf(node);
			if (!text) continue;
			const note = node.kind === 'note';
			if (
				note &&
				!selected &&
				noteLabelAnchors.some(
					(other) =>
						(other.x - anchor.x) ** 2 + (other.y - anchor.y) ** 2 < detail.noteLabelSpacing ** 2
				)
			)
				continue;
			const fontSize = selected || node.kind === 'root' ? 15 : node.depth === 1 ? 12 : 11;
			const box = placeLabel(anchor, text, fontSize, selected, node.depth <= 1, viewport, occupied);
			if (!box) continue;
			occupied.push(box);

			const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
			label.setAttribute('x', String(box.left + box.width / 2));
			label.setAttribute('y', String(box.top + fontSize));
			label.setAttribute('text-anchor', 'middle');
			label.setAttribute('font-size', String(fontSize));
			label.setAttribute('font-weight', selected || node.depth <= 1 ? '650' : '450');
			if (note) {
				noteLabelAnchors.push(anchor);
				if (!selected) label.setAttribute('opacity', String(detail.noteLabelOpacity));
			}
			if (subfolder) {
				namedSubfolders++;
				if (!selected)
					label.setAttribute(
						'fill',
						`color-mix(in srgb, ${branchColor(node)} 36%, var(--color-text))`
					);
			}
			if (selected) label.setAttribute('class', 'tree-hover-label');
			label.textContent = text;
			fragment.appendChild(label);
		}
		layer.replaceChildren(fragment);
	};
}
