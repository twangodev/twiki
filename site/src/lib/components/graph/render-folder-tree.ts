import { select } from 'd3-selection';
import { zoom, zoomIdentity } from 'd3-zoom';
import { site } from '$lib/config';
import { inspectFolderTree, type FolderInspection } from './folder-inspection';
import { createFolderLabelRenderer } from './folder-labels';
import { folderZoomDetail } from './folder-zoom';
import { folderTreeEdgePath, layoutFolderTree, type FolderTreeNode } from './folder-layout';
import { hrefForId, type GraphNode } from './graph-data';

const branchTones = ['#14847c', '#b46b31', '#7960ad', '#4378b0', '#ae5a77', '#638036', '#607e93'];
const svgNamespace = 'http://www.w3.org/2000/svg';

function markerRadiusAtFit(node: FolderTreeNode, currentNote: boolean, noteCount: number) {
	if (node.kind === 'root') return 5.5;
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
		[data-folder-tree] path[data-child-kind="note"] {
			visibility: var(--note-edge-visibility, hidden);
			stroke-opacity: var(--note-edge-opacity);
			stroke-width: 1;
		}
		[data-folder-tree] [data-kind="note"] { opacity: .73 }
		[data-folder-tree] [aria-current="page"] { opacity: 1 }
		[data-folder-tree].is-inspecting [data-kind]:not(.is-traced, .is-member, [aria-current="page"]) { opacity: var(--surrounding-node-opacity) }
		[data-folder-tree].is-inspecting path:not(.is-traced, .is-member) { opacity: var(--surrounding-edge-opacity) }
		[data-folder-tree] path.is-member { stroke-opacity: 1; stroke-width: 1.9 }
		[data-folder-tree] path.is-traced { visibility: visible; stroke-opacity: 1; stroke-width: 2 }
		[data-folder-tree] [data-kind].is-traced, [data-folder-tree] [data-kind].is-member { opacity: 1 }
	`;
	const viewport = append(svg, 'g', { 'data-viewport': '' });
	const plot = append(viewport, 'g');
	const paths = append(plot, 'g', { fill: 'none', 'pointer-events': 'none' });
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
		const path = append(paths, 'path', {
			d: folderTreeEdgePath(edge),
			'data-child-kind': child.kind,
			'data-child-id': child.id,
			stroke: branchColor(child),
			'stroke-opacity': child.depth === 1 ? 0.72 : 'var(--subfolder-edge-opacity)',
			'stroke-width': child.depth === 1 ? 1.8 : 'var(--subfolder-edge-width)',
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
	const renderLabels = createFolderLabelRenderer(labels, tree.nodes, children, nameOf, branchColor);
	for (const node of tree.nodes) {
		const note = node.kind === 'note';
		const mark = note
			? append(plot, 'a', { href: hrefForId(node.id), 'aria-label': nameOf(node) })
			: append(plot, 'g', {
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
			if (current) mark.setAttribute('aria-current', 'page');
		} else {
			dot.setAttribute('stroke', subfolder ? branchColor(node) : 'var(--color-bg)');
			dot.setAttribute('stroke-width', subfolder ? '1.7' : '1.2');
		}
	}

	let width = graph.clientWidth,
		height = graph.clientHeight;
	let layoutScaleX = 1,
		layoutScaleY = 1,
		topPadding = 0;
	let camera = zoomIdentity;
	const currentZoomDetail = () => folderZoomDetail(camera.k, notes.length, width * height);
	let detail = currentZoomDetail();
	let hovered: FolderTreeNode | undefined;
	let focused: FolderTreeNode | undefined;
	let currentInspection: FolderInspection | undefined;
	function highlightInspection(inspection: FolderInspection, highlighted: boolean) {
		for (const node of inspection.pathToRoot) {
			marks.get(node)!.classList.toggle('is-traced', highlighted);
			incomingPaths.get(node)?.classList.toggle('is-traced', highlighted);
		}
		for (const folder of inspection.branchFolders) {
			marks.get(folder)!.classList.toggle('is-member', highlighted);
			incomingPaths.get(folder)!.classList.toggle('is-member', highlighted);
		}
		for (const note of inspection.directNotes) {
			marks.get(note)!.classList.toggle('is-member', highlighted);
		}
	}
	function updateInspection(selected: FolderTreeNode | undefined) {
		if (currentInspection?.selected === selected) return currentInspection;
		if (currentInspection) highlightInspection(currentInspection, false);
		currentInspection = selected && inspectFolderTree(selected, parents, children);
		if (currentInspection) highlightInspection(currentInspection, true);
		svg.classList.toggle('is-inspecting', !!currentInspection);
		return currentInspection;
	}
	let pending = 0;
	function screenPosition(node: FolderTreeNode) {
		return {
			x: camera.applyX(node.x * layoutScaleX),
			y: camera.applyY(topPadding + node.y * layoutScaleY)
		};
	}
	function drawLabels() {
		pending = 0;
		const inspection = updateInspection(hovered ?? focused);
		renderLabels(inspection, detail, { width, height, project: screenPosition });
	}
	function redraw() {
		if (!pending) pending = requestAnimationFrame(drawLabels);
	}
	const selection = select<SVGSVGElement, unknown>(svg);
	const zoomer = zoom<SVGSVGElement, unknown>()
		.extent(
			() =>
				[
					[0, 0],
					[width, height]
				] as [[number, number], [number, number]]
		)
		.scaleExtent([0.5, 64])
		.on('zoom', ({ transform }) => {
			camera = transform;
			viewport.setAttribute('transform', camera.toString());
			updateDetail();
			redraw();
		});
	selection.call(zoomer);
	function updateDetail() {
		detail = currentZoomDetail();
		const style = plot.style;
		style.setProperty('--note-edge-visibility', detail.zoomedIn ? 'visible' : 'hidden');
		style.setProperty('--note-edge-opacity', String(detail.noteEdgeOpacity));
		style.setProperty('--subfolder-edge-opacity', String(detail.subfolderEdgeOpacity));
		style.setProperty('--subfolder-edge-width', detail.subfolderEdgeWidth + 'px');
		style.setProperty('--surrounding-node-opacity', String(detail.surroundingNodeOpacity));
		style.setProperty('--surrounding-edge-opacity', String(detail.surroundingEdgeOpacity));
		style.setProperty('--tree-hit-width', detail.noteHitWidth + 'px');
		style.setProperty('--tree-rx', detail.markerScale / layoutScaleX + 'px');
		style.setProperty('--tree-ry', detail.markerScale / layoutScaleY + 'px');
	}
	function resize() {
		const nextWidth = Math.max(1, graph.clientWidth),
			nextHeight = Math.max(1, graph.clientHeight);
		const previousCenterX = camera.invertX(width / 2) / layoutScaleX;
		const previousCenterY = (camera.invertY(height / 2) - topPadding) / layoutScaleY;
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
			camera.k === 1 && camera.x === 0 && camera.y === 0
				? zoomIdentity
				: zoomIdentity
						.translate(
							width / 2 - previousCenterX * layoutScaleX * camera.k,
							height / 2 - (previousCenterY * layoutScaleY + topPadding) * camera.k
						)
						.scale(camera.k);
		selection.call(zoomer.transform, next);
	}
	function eventNode(target: EventTarget | null) {
		const el = target instanceof Element ? target.closest('[data-kind]') : null;
		return el ? nodeForElement.get(el) : undefined;
	}
	selection
		.on('pointerover.tree pointerout.tree', (e: PointerEvent) => {
			hovered = eventNode(e.type === 'pointerover' ? e.target : e.relatedTarget);
			redraw();
		})
		.on('focusin.tree focusout.tree', (e: FocusEvent) => {
			focused = eventNode(e.type === 'focusin' ? e.target : e.relatedTarget);
			if (focused) {
				hovered = undefined;
				const x = focused.x * layoutScaleX,
					y = topPadding + focused.y * layoutScaleY;
				if (
					camera.applyX(x) < 5 ||
					camera.applyX(x) > width - 5 ||
					camera.applyY(y) < 5 ||
					camera.applyY(y) > height - 5
				)
					selection.call(zoomer.translateTo, x, y);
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
		})
		.on('keydown.tree', (e: KeyboardEvent) => {
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			const step = 60 / camera.k;
			switch (e.key) {
				case '+':
				case '=':
					selection.call(zoomer.scaleBy, 1.4);
					break;
				case '-':
					selection.call(zoomer.scaleBy, 1 / 1.4);
					break;
				case 'Home':
					selection.call(zoomer.transform, zoomIdentity);
					break;
				case 'ArrowLeft':
					selection.call(zoomer.translateBy, step, 0);
					break;
				case 'ArrowRight':
					selection.call(zoomer.translateBy, -step, 0);
					break;
				case 'ArrowUp':
					selection.call(zoomer.translateBy, 0, step);
					break;
				case 'ArrowDown':
					selection.call(zoomer.translateBy, 0, -step);
					break;
				default:
					return;
			}
			e.preventDefault();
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
		selection.on('.zoom', null).on('.tree', null);
		svg.remove();
	};
}
