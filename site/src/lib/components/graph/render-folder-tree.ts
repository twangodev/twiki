import { select } from 'd3-selection';
import { zoomIdentity } from 'd3-zoom';
import { site } from '$lib/config';
import { createFolderCamera } from './folder-camera';
import { createFolderHighlight, folderHoverDurationMs } from './folder-highlight';
import { inspectFolderTree, type FolderInspection } from './folder-inspection';
import { createFolderLabelRenderer, hoveredLabelScale } from './folder-labels';
import { folderZoomDetail, type FolderZoomDetail } from './folder-zoom';
import { folderTreeEdgePath, layoutFolderTree, type FolderTreeNode } from './folder-layout';
import { hrefForId, type GraphNode } from './graph-data';

const branchTones = ['#14847c', '#b46b31', '#7960ad', '#4378b0', '#ae5a77', '#638036', '#607e93'];
const svgNamespace = 'http://www.w3.org/2000/svg';
const rootRadiusPx = 5.5;
const maxMarkerScaleDrift = 2.5;

function plotSize(graph: HTMLElement) {
	const width = Math.max(1, graph.clientWidth);
	const height = Math.max(1, graph.clientHeight);
	const plotWidth = width - Math.min(24, width * 0.08);
	const plotHeight = height - Math.min(80, height * 0.2);
	return {
		width,
		height,
		longSide: Math.max(plotWidth, plotHeight),
		shortSide: Math.min(plotWidth, plotHeight),
		portrait: plotHeight > plotWidth
	};
}

function markerRadiusAtFit(node: FolderTreeNode, currentNote: boolean, noteCount: number) {
	if (node.kind === 'root') return rootRadiusPx;
	if (node.kind === 'folder') return node.depth === 1 ? 4.8 : 3.5;
	if (currentNote) return 3;
	return noteCount > 500 ? 1.55 : 2.2;
}

function append<K extends keyof SVGElementTagNameMap>(
	parent: Element,
	tag: K,
	attributes: Record<string, string | number> = {}
): SVGElementTagNameMap[K] {
	const element = document.createElementNS(svgNamespace, tag);
	for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
	parent.appendChild(element);
	return element;
}

export function renderFolderTree(
	graph: HTMLElement,
	notes: readonly GraphNode[],
	currentId: string | undefined,
	navigate: (id: string) => void
): () => void {
	graph.replaceChildren();
	graph.dataset.graphReady = 'false';
	const initial = plotSize(graph);
	const tree = layoutFolderTree(notes, initial.longSide / initial.shortSide);
	const svg = append(graph, 'svg', {
		width: '100%',
		height: '100%',
		tabindex: 0,
		'data-folder-tree': '',
		'aria-label': `${site.name} folder tree`
	});
	svg.style.cssText = 'display:block;touch-action:none;user-select:none;overflow:hidden';
	append(svg, 'style').textContent = `
		[data-folder-tree] [data-kind="note"]:not([aria-current="page"]) { fill-opacity: .73 }
		[data-folder-tree].is-inspecting :is([data-base-marks], [data-base-edges]) { opacity: .2 }
		[data-folder-tree] path:is(.is-traced, .is-member) { visibility: visible }
		[data-folder-tree] text { transform-box: fill-box; transform-origin: center bottom }
		[data-folder-tree] .tree-hover-label { transform: scale(${hoveredLabelScale}) }
		@media (prefers-reduced-motion: no-preference) {
			[data-folder-tree] [data-base-marks], [data-folder-tree] [data-base-edges] {
				transition: opacity ${folderHoverDurationMs}ms linear;
			}
			[data-folder-tree] text { transition: transform 100ms linear }
			[data-folder-tree] .tree-hover-label { transition-property: transform, opacity }
			@starting-style {
				[data-folder-tree] .tree-hover-label { transform: scale(1) }
			}
		}
	`;
	const viewport = append(svg, 'g', { 'data-viewport': '' });
	const plot = append(viewport, 'g');
	const paths = append(plot, 'g', {
		'data-base-edges': '',
		fill: 'none',
		'pointer-events': 'none'
	});
	const noteEdges = append(paths, 'g', { 'data-note-edges': '' });
	const folderEdges = append(paths, 'g');
	const topLevelEdges = append(paths, 'g', { 'stroke-opacity': 0.3, 'stroke-width': 1.5 });
	const markers = append(plot, 'g', { 'data-base-marks': '' });
	const overlay = append(plot, 'g', { 'pointer-events': 'none', 'aria-hidden': 'true' });
	const branches = tree.nodes.filter((node) => node.kind === 'folder' && node.depth === 1);
	const colors = new Map(
		branches.map((node, i) => [
			node.id,
			`color-mix(in srgb, ${branchTones[i % branchTones.length]} 77%, var(--color-text))`
		])
	);
	const branchColor = (node: FolderTreeNode) => colors.get(node.branch) ?? 'var(--color-muted)';
	const parents = new Map<FolderTreeNode, FolderTreeNode>();
	const incomingPaths = new Map<FolderTreeNode, SVGPathElement>();
	const children = new Map<FolderTreeNode, FolderTreeNode[]>();
	for (const edge of tree.edges) {
		const { parent, child } = edge;
		const layer =
			child.kind === 'note' ? noteEdges : child.depth === 1 ? topLevelEdges : folderEdges;
		const path = append(layer, 'path', {
			d: folderTreeEdgePath(edge),
			'data-child-kind': child.kind,
			'data-child-id': child.id,
			stroke: branchColor(child),
			'vector-effect': 'non-scaling-stroke'
		});
		parents.set(child, parent);
		incomingPaths.set(child, path);
		const siblings = children.get(parent);
		if (siblings) siblings.push(child);
		else children.set(parent, [child]);
	}

	const nodeForElement = new WeakMap<Element, FolderTreeNode>();
	const marks = new Map<FolderTreeNode, SVGElement>();
	const nameOf = (n: FolderTreeNode) => (n.kind === 'root' ? site.name : n.label);
	const labels = append(svg, 'g', {
		fill: 'var(--color-text)',
		stroke: 'var(--color-bg)',
		'stroke-width': 3,
		'stroke-linejoin': 'round',
		'paint-order': 'stroke',
		'pointer-events': 'none',
		'aria-hidden': 'true'
	});
	const labelRenderer = createFolderLabelRenderer(
		labels,
		tree.nodes,
		children,
		nameOf,
		branchColor,
		nodeForElement
	);
	for (const node of tree.nodes) {
		const note = node.kind === 'note';
		const mark = note
			? append(markers, 'a', { href: hrefForId(node.id), 'aria-label': nameOf(node) })
			: append(markers, 'g', {
					tabindex: 0,
					role: 'group',
					'aria-label': node.kind === 'root' ? nameOf(node) : `Folder ${node.id}`
				});
		mark.dataset.kind = node.kind;
		mark.dataset.id = node.id;
		mark.setAttribute('transform', `translate(${node.x},${node.y})`);
		mark.style.cursor = 'pointer';
		nodeForElement.set(mark, node);
		marks.set(node, mark);
		const current = note && node.id === currentId;
		const radius = markerRadiusAtFit(node, current, notes.length);
		const subfolder = node.kind === 'folder' && node.depth > 1;
		const nodeColor = current || node.kind === 'root' ? 'var(--color-accent)' : branchColor(node);
		const dot = append(mark, 'ellipse', {
			fill: subfolder ? 'var(--color-bg)' : nodeColor
		});
		dot.style.cssText = `rx:calc(var(--tree-unit) * ${radius});ry:calc(var(--tree-unit) * ${radius})`;
		dot.setAttribute('vector-effect', 'non-scaling-stroke');
		if (note) {
			dot.setAttribute('stroke', 'transparent');
			dot.setAttribute('stroke-width', '8');
			if (current) mark.setAttribute('aria-current', 'page');
		} else {
			dot.setAttribute('stroke', subfolder ? branchColor(node) : 'var(--color-bg)');
			dot.setAttribute('stroke-width', subfolder ? '1.7' : '1.2');
			const hit = dot.cloneNode(false) as SVGEllipseElement;
			hit.setAttribute('fill', 'none');
			hit.setAttribute('stroke', 'transparent');
			hit.setAttribute('stroke-width', '8');
			mark.appendChild(hit);
		}
	}

	const highlight = createFolderHighlight(overlay, marks, incomingPaths);
	let width = 0,
		height = 0;
	let layoutScale = 1;
	let placement = new DOMMatrix();
	let styledScale: number | undefined;
	let paintedMarkerScale: number | undefined;
	let detail: FolderZoomDetail;
	let hovered: FolderTreeNode | undefined;
	let focused: FolderTreeNode | undefined;
	let pointerType = '';
	let pressedMark: FolderTreeNode | undefined;
	let currentInspection: FolderInspection | undefined;
	let pending = 0;
	function screenPosition(node: FolderTreeNode) {
		const point = placement.transformPoint(node);
		return {
			x: camera.current.applyX(point.x),
			y: camera.current.applyY(point.y)
		};
	}
	function drawLabels() {
		cancelAnimationFrame(pending);
		pending = 0;
		const selected = hovered ?? focused;
		if (currentInspection?.selected !== selected) {
			currentInspection = selected && inspectFolderTree(selected, parents, children);
			highlight.render(currentInspection);
			svg.classList.toggle('is-inspecting', !!currentInspection);
		}
		labelRenderer.render(currentInspection, detail, { width, height, project: screenPosition });
	}
	function redraw() {
		if (!pending) pending = requestAnimationFrame(drawLabels);
	}
	const camera = createFolderCamera(
		svg,
		() => ({ width, height }),
		(transform, settled) => {
			viewport.setAttribute('transform', transform.toString());
			detail = folderZoomDetail(transform.k, notes.length, width * height, settled);
			if (styledScale !== transform.k) {
				styledScale = transform.k;
				noteEdges.style.visibility = detail.zoomedIn ? 'visible' : 'hidden';
				noteEdges.style.opacity = String(detail.noteEdgeOpacity);
				folderEdges.style.opacity = String(detail.subfolderEdgeOpacity);
			}
			updateStrokeGeometry(settled);
			drawLabels();
		}
	);
	function updateStrokeGeometry(settled: boolean) {
		if (paintedMarkerScale === detail.markerScale) return;
		if (paintedMarkerScale !== undefined && !settled) {
			const drift = paintedMarkerScale / detail.markerScale;
			if (drift < maxMarkerScaleDrift && drift > 1 / maxMarkerScaleDrift) return;
		}
		paintedMarkerScale = detail.markerScale;
		const unit = detail.markerScale / layoutScale + 'px';
		markers.style.setProperty('--tree-unit', unit);
		overlay.style.setProperty('--tree-unit', unit);
		folderEdges.setAttribute('stroke-width', String(detail.subfolderEdgeWidth));
	}
	function resize(size: ReturnType<typeof plotSize>) {
		if (size.width === width && size.height === height) return;
		const transform = camera.current;
		const center = placement.inverse().transformPoint({
			x: transform.invertX(width / 2),
			y: transform.invertY(height / 2)
		});
		width = size.width;
		height = size.height;
		layoutScale = Math.min(size.longSide / tree.width, size.shortSide / tree.height);
		placement = new DOMMatrix()
			.translate(width / 2, height / 2)
			.rotate(size.portrait ? 90 : 0)
			.scale(layoutScale)
			.translate(-tree.width / 2, -tree.height / 2);
		plot.setAttribute('transform', placement.toString());
		const nextCenter = placement.transformPoint(center);
		const next =
			transform.k === 1 && transform.x === 0 && transform.y === 0
				? zoomIdentity
				: zoomIdentity
						.translate(
							width / 2 - nextCenter.x * transform.k,
							height / 2 - nextCenter.y * transform.k
						)
						.scale(transform.k);
		styledScale = undefined;
		paintedMarkerScale = undefined;
		camera.resetTo(next);
	}
	function eventNode(target: EventTarget | null) {
		const el =
			target instanceof Element ? target.closest('[data-kind], text[data-label-for]') : null;
		return el ? nodeForElement.get(el) : undefined;
	}
	const selection = select(svg)
		.on('pointerdown.tree', (e: PointerEvent) => {
			pointerType = e.pointerType;
			pressedMark = pointerType === 'touch' ? undefined : eventNode(e.target);
		})
		.on('pointerover.tree pointerout.tree pointerup.tree', (e: PointerEvent) => {
			if (e.type === 'pointerup') pressedMark = undefined;
			if (e.buttons || e.pointerType === 'touch') return;
			const next = eventNode(e.type === 'pointerout' ? e.relatedTarget : e.target);
			if (next === hovered) return;
			hovered = next;
			redraw();
		})
		.on('focusin.tree focusout.tree', (e: FocusEvent) => {
			const next = eventNode(e.type === 'focusin' ? e.target : e.relatedTarget);
			focused = next === pressedMark ? undefined : next;
			if (focused) {
				hovered = undefined;
				const point = placement.transformPoint(focused);
				camera.reveal(point.x, point.y);
			}
			redraw();
		})
		.on('click.tree auxclick.tree', (e: MouseEvent) => {
			const node = eventNode(e.target);
			if (!e.defaultPrevented && !e.button && node?.kind !== 'note') {
				pressedMark = e.detail && pointerType !== 'touch' ? node : undefined;
				(node ? marks.get(node)! : svg).focus({ preventScroll: true });
				if (pressedMark) {
					focused = undefined;
					hovered = pressedMark;
					pressedMark = undefined;
					redraw();
				}
				return;
			}
			if (node?.kind !== 'note' || e.defaultPrevented) return;
			if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
				if (e.target instanceof SVGTextElement)
					marks.get(node)!.dispatchEvent(new MouseEvent(e.type, e));
				return;
			}
			e.preventDefault();
			navigate(node.id);
		});
	resize(initial);
	const observer = new ResizeObserver(() => resize(plotSize(graph)));
	observer.observe(graph);
	graph.dataset.graphNodes = String(tree.nodes.length);
	graph.dataset.graphNotes = String(notes.length);
	graph.dataset.graphFolders = String(tree.nodes.filter((node) => node.kind === 'folder').length);
	graph.dataset.graphLinks = String(tree.edges.length);
	graph.dataset.graphReady = 'true';
	return () => {
		observer.disconnect();
		cancelAnimationFrame(pending);
		selection.on('.tree', null);
		camera.destroy();
		highlight.destroy();
		labelRenderer.destroy();
		svg.remove();
	};
}
