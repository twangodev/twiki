import { select } from 'd3-selection';
import { zoomIdentity } from 'd3-zoom';
import { site } from '$lib/config';
import { createFolderCamera } from './folder-camera';
import { createFolderHighlight } from './folder-highlight';
import { inspectFolderTree, type FolderInspection } from './folder-inspection';
import { createFolderLabelRenderer } from './folder-labels';
import { folderZoomDetail, type FolderZoomDetail } from './folder-zoom';
import { folderTreeEdgePath, layoutFolderTree, type FolderTreeNode } from './folder-layout';
import { hrefForId, type GraphNode } from './graph-data';

const branchTones = ['#14847c', '#b46b31', '#7960ad', '#4378b0', '#ae5a77', '#638036', '#607e93'];
const svgNamespace = 'http://www.w3.org/2000/svg';
const rootRadiusPx = 5.5;
const markerResizeTolerancePx = 0.75;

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
	const tree = layoutFolderTree(notes);
	const svg = append(graph, 'svg', {
		width: '100%',
		height: '100%',
		tabindex: 0,
		'data-folder-tree': '',
		'aria-label': `${site.name} folder tree`
	});
	svg.style.cssText = 'display:block;touch-action:none;user-select:none;overflow:hidden';
	append(svg, 'style').textContent = `
		[data-folder-tree] [data-kind="note"] { opacity: .73 }
		[data-folder-tree] [aria-current="page"] { opacity: 1 }
		[data-folder-tree] path.is-traced { visibility: visible }
		@media (prefers-reduced-motion: no-preference) {
			[data-folder-tree] [data-base-marks], [data-folder-tree] [data-base-edges] {
				transition: opacity 180ms ease-out;
			}
			[data-folder-tree] text { transition: font-size 100ms ease-out }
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
	const topLevelEdges = append(paths, 'g', { 'stroke-opacity': 0.72, 'stroke-width': 1.8 });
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
		branchColor
	);
	let currentNote: FolderTreeNode | undefined;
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
		nodeForElement.set(mark, node);
		marks.set(node, mark);
		const current = note && node.id === currentId;
		const radius = markerRadiusAtFit(node, current, notes.length);
		const subfolder = node.kind === 'folder' && node.depth > 1;
		const nodeColor = current || node.kind === 'root' ? 'var(--color-accent)' : branchColor(node);
		const dot = append(mark, 'ellipse', {
			fill: subfolder ? 'var(--color-bg)' : nodeColor
		});
		dot.style.cssText = `rx:calc(var(--tree-rx) * ${radius});ry:calc(var(--tree-ry) * ${radius})`;
		dot.setAttribute('vector-effect', 'non-scaling-stroke');
		if (note) {
			dot.setAttribute('stroke', 'transparent');
			dot.style.strokeWidth = 'var(--tree-hit-width)';
			mark.style.cursor = 'pointer';
			if (current) {
				mark.setAttribute('aria-current', 'page');
				currentNote = node;
			}
		} else {
			dot.setAttribute('stroke', subfolder ? branchColor(node) : 'var(--color-bg)');
			dot.setAttribute('stroke-width', subfolder ? '1.7' : '1.2');
		}
	}

	const highlight = createFolderHighlight(overlay, marks, incomingPaths, currentNote);
	let width = 0,
		height = 0;
	let layoutScaleX = 1,
		layoutScaleY = 1,
		topPadding = 0;
	let styledScale: number | undefined;
	let paintedMarkerScale: number | undefined;
	let detail: FolderZoomDetail;
	let hovered: FolderTreeNode | undefined;
	let focused: FolderTreeNode | undefined;
	let currentInspection: FolderInspection | undefined;
	let pending = 0;
	function dimSurroundings() {
		markers.style.opacity = String(currentInspection ? detail.surroundingNodeOpacity : 1);
		paths.style.opacity = String(currentInspection ? detail.surroundingEdgeOpacity : 1);
	}
	function screenPosition(node: FolderTreeNode) {
		return {
			x: camera.current.applyX(node.x * layoutScaleX),
			y: camera.current.applyY(topPadding + node.y * layoutScaleY)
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
			dimSurroundings();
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
			if (styledScale !== transform.k) {
				styledScale = transform.k;
				detail = folderZoomDetail(transform.k, notes.length, width * height);
				noteEdges.style.visibility = detail.zoomedIn ? 'visible' : 'hidden';
				noteEdges.style.opacity = String(detail.noteEdgeOpacity);
				folderEdges.style.opacity = String(detail.subfolderEdgeOpacity);
				if (currentInspection) dimSurroundings();
			}
			updateStrokeGeometry(transform.k, settled);
			drawLabels();
		}
	);
	function updateStrokeGeometry(scale: number, settled: boolean) {
		if (paintedMarkerScale === detail.markerScale) return;
		if (paintedMarkerScale !== undefined && !settled) {
			const radiusErrorPx =
				Math.abs(detail.markerScale - paintedMarkerScale) * scale * rootRadiusPx;
			if (radiusErrorPx < markerResizeTolerancePx) return;
		}
		paintedMarkerScale = detail.markerScale;
		const style = plot.style;
		style.setProperty('--tree-hit-width', detail.noteHitWidth + 'px');
		style.setProperty('--tree-rx', detail.markerScale / layoutScaleX + 'px');
		style.setProperty('--tree-ry', detail.markerScale / layoutScaleY + 'px');
		folderEdges.setAttribute('stroke-width', String(detail.subfolderEdgeWidth));
	}
	function resize() {
		const nextWidth = Math.max(1, graph.clientWidth),
			nextHeight = Math.max(1, graph.clientHeight);
		if (nextWidth === width && nextHeight === height) return;
		const transform = camera.current;
		const previousCenterX = transform.invertX(width / 2) / layoutScaleX;
		const previousCenterY = (transform.invertY(height / 2) - topPadding) / layoutScaleY;
		width = nextWidth;
		height = nextHeight;
		topPadding = Math.min(40, height * 0.1);
		layoutScaleX = width / tree.width;
		layoutScaleY = Math.max(1, height - 2 * topPadding) / tree.height;
		plot.setAttribute(
			'transform',
			`translate(0,${topPadding}) scale(${layoutScaleX},${layoutScaleY})`
		);
		const next =
			transform.k === 1 && transform.x === 0 && transform.y === 0
				? zoomIdentity
				: zoomIdentity
						.translate(
							width / 2 - previousCenterX * layoutScaleX * transform.k,
							height / 2 - (previousCenterY * layoutScaleY + topPadding) * transform.k
						)
						.scale(transform.k);
		styledScale = undefined;
		paintedMarkerScale = undefined;
		camera.resetTo(next);
	}
	function eventNode(target: EventTarget | null) {
		const el = target instanceof Element ? target.closest('[data-kind]') : null;
		return el ? nodeForElement.get(el) : undefined;
	}
	const selection = select(svg)
		.on('pointerover.tree pointerout.tree pointerup.tree', (e: PointerEvent) => {
			if (e.buttons || e.pointerType === 'touch') return;
			const next = eventNode(e.type === 'pointerout' ? e.relatedTarget : e.target);
			if (next === hovered) return;
			hovered = next;
			redraw();
		})
		.on('focusin.tree focusout.tree', (e: FocusEvent) => {
			focused = eventNode(e.type === 'focusin' ? e.target : e.relatedTarget);
			if (focused) {
				hovered = undefined;
				camera.reveal(focused.x * layoutScaleX, topPadding + focused.y * layoutScaleY);
			}
			redraw();
		})
		.on('click.tree', (e: MouseEvent) => {
			const node = eventNode(e.target);
			if (!e.defaultPrevented && !e.button && node?.kind !== 'note') {
				(node ? marks.get(node)! : svg).focus({ preventScroll: true });
				return;
			}
			if (
				node?.kind !== 'note' ||
				e.defaultPrevented ||
				e.button ||
				e.ctrlKey ||
				e.metaKey ||
				e.shiftKey ||
				e.altKey
			)
				return;
			e.preventDefault();
			navigate(node.id);
		});
	resize();
	const observer = new ResizeObserver(resize);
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
