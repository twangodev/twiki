import type { FolderInspection } from './folder-inspection';
import type { FolderTreeNode } from './folder-layout';
import type { FolderZoomDetail } from './folder-zoom';

export const hoveredLabelScale = 1.1;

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

interface MountedLabel {
	element: SVGTextElement;
	visible: boolean;
	fade?: Animation;
	offset: ScreenPoint;
}

function setAttribute(label: SVGTextElement, name: string, value: string | null) {
	if (label.getAttribute(name) === value) return;
	if (value === null) label.removeAttribute(name);
	else label.setAttribute(name, value);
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

function placeLabel(
	anchor: ScreenPoint,
	text: string,
	fontSize: number,
	selected: boolean,
	topLevel: boolean,
	viewport: LabelViewport,
	occupied: LabelBounds[],
	previousBaseline?: number
): LabelBounds | undefined {
	const width = Math.min(viewport.width - 8, text.length * fontSize * 0.59 + 6);
	const height = fontSize + 4;
	const left = Math.min(Math.max(4, anchor.x - width / 2), viewport.width - 4 - width);
	if (previousBaseline !== undefined) {
		const top = Math.max(0, Math.min(viewport.height - height, previousBaseline - fontSize));
		return { left, top, width, height };
	}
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
	branchColor: (node: FolderTreeNode) => string,
	nodeForElement: WeakMap<Element, FolderTreeNode>
) {
	const folders = overviewFolderOrder(nodes, children);
	const foldersAndNotes = [...folders, ...nodes.filter((node) => node.kind === 'note')];
	const mounted = new Map<FolderTreeNode, MountedLabel>();
	const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

	function finishFade(node: FolderTreeNode, label: MountedLabel) {
		label.fade?.cancel();
		label.fade = undefined;
		if (!label.visible) {
			label.element.remove();
			mounted.delete(node);
		}
	}

	function setVisibility(node: FolderTreeNode, label: MountedLabel, visible: boolean) {
		if (label.visible === visible) return;
		label.visible = visible;
		label.element.style.pointerEvents = visible ? 'all' : 'none';
		if (reducedMotion.matches) return finishFade(node, label);
		if (label.fade) {
			label.fade.reverse();
			return;
		}
		// An empty end keyframe follows the note's zoom-dependent opacity.
		const fade = label.element.animate([{ opacity: 0 }, {}], {
			duration: 100,
			easing: 'linear',
			direction: visible ? 'normal' : 'reverse',
			fill: 'both'
		});
		label.fade = fade;
		fade.onfinish = () => {
			if (label.fade === fade && fade.playState === 'finished') finishFade(node, label);
		};
	}

	function onMotionPreferenceChange() {
		if (reducedMotion.matches)
			for (const [node, label] of mounted) if (label.fade) finishFade(node, label);
	}
	reducedMotion.addEventListener('change', onMotionPreferenceChange);

	function render(
		inspection: FolderInspection | undefined,
		detail: FolderZoomDetail,
		viewport: LabelViewport
	) {
		const context = detail.showNoteLabels ? foldersAndNotes : folders;
		const candidates = inspection ? [inspection.selected, ...context] : context;
		const visible = new Set<FolderTreeNode>();
		const occupied: LabelBounds[] = [];
		const noteLabelAnchors: ScreenPoint[] = [];
		let contextSubfolderCount = 0;

		for (const node of candidates) {
			if (visible.has(node)) continue;
			const selected = node === inspection?.selected;
			const subfolder = node.kind === 'folder' && node.depth > 1;
			const contextSubfolder = subfolder && !selected;
			if (contextSubfolder && contextSubfolderCount >= detail.subfolderLabelLimit) {
				if (!detail.showNoteLabels) break;
				continue;
			}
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
			const fontSize = node.kind === 'root' ? 15 : node.depth === 1 ? 12 : 11;
			const drawnSize = selected ? fontSize * hoveredLabelScale : fontSize;
			let label = mounted.get(node);
			const box = placeLabel(
				anchor,
				text,
				drawnSize,
				selected,
				node.depth <= 1,
				viewport,
				occupied,
				selected && label?.visible ? anchor.y + label.offset.y : undefined
			);
			if (!box) continue;
			occupied.push(box);

			if (note) noteLabelAnchors.push(anchor);
			if (contextSubfolder) contextSubfolderCount++;
			visible.add(node);

			if (!label) {
				const element = document.createElementNS('http://www.w3.org/2000/svg', 'text');
				element.setAttribute('text-anchor', 'middle');
				element.dataset.labelFor = node.id;
				element.dataset.labelKind = node.kind;
				element.style.cursor = 'pointer';
				nodeForElement.set(element, node);
				layer.appendChild(element);
				label = { element, visible: false, offset: { x: 0, y: 0 } };
				mounted.set(node, label);
			}
			const { element } = label;
			const x = box.left + box.width / 2;
			const y = box.top + drawnSize;
			label.offset = { x: x - anchor.x, y: y - anchor.y };
			setAttribute(element, 'x', String(x));
			setAttribute(element, 'y', String(y));
			setAttribute(element, 'font-size', String(fontSize));
			setAttribute(element, 'font-weight', selected || node.depth <= 1 ? '650' : '450');
			setAttribute(element, 'opacity', note && !selected ? String(detail.noteLabelOpacity) : null);
			setAttribute(
				element,
				'fill',
				subfolder && !selected
					? `color-mix(in srgb, ${branchColor(node)} 36%, var(--color-text))`
					: null
			);
			setAttribute(element, 'class', selected ? 'tree-hover-label' : null);
			if (element.textContent !== text) element.textContent = text;
			setVisibility(node, label, true);
		}

		for (const [node, label] of mounted) {
			if (visible.has(node)) continue;
			const anchor = viewport.project(node);
			setAttribute(label.element, 'x', String(anchor.x + label.offset.x));
			setAttribute(label.element, 'y', String(anchor.y + label.offset.y));
			setAttribute(label.element, 'class', null);
			setVisibility(node, label, false);
		}
	}

	function destroy() {
		reducedMotion.removeEventListener('change', onMotionPreferenceChange);
		for (const label of mounted.values()) label.fade?.cancel();
		mounted.clear();
	}
	return { render, destroy };
}
