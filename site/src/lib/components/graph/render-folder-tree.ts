import { select } from 'd3-selection';
import { zoom, zoomIdentity } from 'd3-zoom';
import { site } from '$lib/config';
import { folderTreeEdgePath, layoutFolderTree, type FolderTreeNode } from './folder-layout';
import { hrefForId, type GraphNode } from './graph-data';

const branchTones = ['#14847c', '#b46b31', '#7960ad', '#4378b0', '#ae5a77', '#638036', '#607e93'];
const svgNamespace = 'http://www.w3.org/2000/svg';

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
			stroke-opacity: calc(.65 * var(--tree-detail, 0));
			stroke-width: 1;
		}
		[data-folder-tree] [data-kind="note"] { opacity: .73 }
		[data-folder-tree] [aria-current="page"] { opacity: 1 }
		[data-folder-tree].is-inspecting [data-kind]:not(.is-traced, .is-member, [aria-current="page"]) { opacity: calc(.38 + .28 * var(--tree-detail, 0)) }
		[data-folder-tree].is-inspecting path:not(.is-traced, .is-member) { opacity: calc(.35 + .45 * var(--tree-detail, 0)) }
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
	const incoming = new Map<FolderTreeNode, { parent: FolderTreeNode; path: SVGPathElement }>();
	const children = new Map<FolderTreeNode, FolderTreeNode[]>();
	for (const edge of tree.edges) {
		const { parent, child } = edge;
		const path = append(paths, 'path', {
			d: folderTreeEdgePath(edge),
			'data-child-kind': child.kind,
			'data-child-id': child.id,
			stroke: branchColor(child),
			'stroke-opacity': child.depth === 1 ? 0.72 : 'calc(.8 + .18 * var(--tree-detail, 0))',
			'stroke-width': child.depth === 1 ? 1.8 : 'calc(1.45px + .4px * var(--tree-detail, 0))',
			'vector-effect': 'non-scaling-stroke'
		});
		incoming.set(child, { parent, path });
		const siblings = children.get(parent);
		if (siblings) siblings.push(child);
		else children.set(parent, [child]);
	}

	const nodeForElement = new WeakMap<Element, FolderTreeNode>();
	const marks = new Map<FolderTreeNode, SVGElement>();
	const nameOf = (n: FolderTreeNode) => (n.kind === 'root' ? site.name : n.label);
	const folders = tree.nodes.filter((n) => n.kind !== 'note').sort((a, b) => a.depth - b.depth);
	const labels = append(svg, 'g', {
		fill: 'var(--color-text)',
		stroke: 'var(--color-bg)',
		'stroke-width': 3,
		'stroke-linejoin': 'round',
		'paint-order': 'stroke',
		'pointer-events': 'none',
		'aria-hidden': 'true'
	});
	const subfolders = folders.filter((node) => node.depth > 1 && node.label);
	subfolders.sort((a, b) => (children.get(b)?.length ?? 0) - (children.get(a)?.length ?? 0));
	// Give each branch a turn at an overview label before filling space with siblings.
	const branchCounts = new Map<string, number>();
	const branchRanks = new Map<FolderTreeNode, number>();
	for (const folder of subfolders) {
		const rank = branchCounts.get(folder.branch) ?? 0;
		branchRanks.set(folder, rank);
		branchCounts.set(folder.branch, rank + 1);
	}
	subfolders.sort((a, b) => branchRanks.get(a)! - branchRanks.get(b)!);
	const folderLabels = [...folders.filter((node) => node.depth <= 1), ...subfolders];
	const labelNodes = [...folderLabels, ...tree.nodes.filter((node) => node.kind === 'note')];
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
		const radius =
			node.kind === 'root'
				? 5.5
				: node.kind === 'folder'
					? node.depth === 1
						? 4.8
						: 3.5
					: current
						? 3
						: notes.length > 500
							? 1.55
							: 2.2;
		const subfolder = node.kind === 'folder' && node.depth > 1;
		const dot = append(mark, 'ellipse', {
			fill: subfolder
				? 'var(--color-bg)'
				: current || node.kind === 'root'
					? 'var(--color-accent)'
					: branchColor(node)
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
	let kx = 1,
		ky = 1,
		top = 0;
	let camera = zoomIdentity;
	let hovered: FolderTreeNode | undefined;
	let focused: FolderTreeNode | undefined;
	let inspected: FolderTreeNode | undefined;
	const tracedElements: SVGElement[] = [];
	const memberElements: SVGElement[] = [];
	const branchFolders: FolderTreeNode[] = [];
	const directNotes: FolderTreeNode[] = [];
	const ancestors: FolderTreeNode[] = [];
	function trace(selected: FolderTreeNode | undefined) {
		if (inspected === selected) return;
		for (const item of tracedElements) item.classList.remove('is-traced');
		for (const item of memberElements) item.classList.remove('is-member');
		memberElements.length = 0;
		branchFolders.length = 0;
		directNotes.length = 0;
		tracedElements.length = 0;
		ancestors.length = 0;
		inspected = selected;
		svg.classList.toggle('is-inspecting', !!selected);
		if (!selected) return;
		let node = selected;
		for (;;) {
			ancestors.push(node);
			tracedElements.push(marks.get(node)!);
			const edge = incoming.get(node);
			if (!edge) break;
			tracedElements.push(edge.path);
			node = edge.parent;
		}
		for (const item of tracedElements) item.classList.add('is-traced');
		for (const child of children.get(selected) ?? []) {
			if (child.kind === 'folder') branchFolders.push(child);
			else {
				directNotes.push(child);
				memberElements.push(marks.get(child)!);
			}
		}
		for (let i = 0; i < branchFolders.length; i++) {
			const folder = branchFolders[i];
			memberElements.push(marks.get(folder)!, incoming.get(folder)!.path);
			if (selected.kind === 'folder') {
				for (const child of children.get(folder) ?? []) {
					if (child.kind === 'folder') branchFolders.push(child);
				}
			}
		}
		for (const item of memberElements) item.classList.add('is-member');
	}
	let pending = 0;
	function drawLabels() {
		pending = 0;
		const selected = hovered ?? focused;
		trace(selected);
		const occupied: { x: number; y: number; w: number; h: number }[] = [];
		const namedNotes: { x: number; y: number }[] = [];
		const fragment = document.createDocumentFragment();
		const zoomIn = Math.max(0, camera.k - 1);
		const smallVault = notes.length <= 16;
		const showNoteLabels = smallVault || zoomIn > 0;
		// Reserve more space between note titles near fit; closer views can label siblings.
		const noteSpacing = smallVault || !zoomIn ? 0 : 90 / zoomIn;
		const noteOpacity = smallVault ? 1 : Math.min(1, zoomIn * 1.5);
		const context = showNoteLabels ? labelNodes : folderLabels;
		const inspection = selected
			? [...ancestors, ...branchFolders, ...(showNoteLabels ? directNotes : [])]
			: [];
		const nodes = !selected
			? context
			: zoomIn === 0
				? inspection
				: [...new Set([...inspection, ...context])];
		const subfolderLabelLimit = selected
			? Infinity
			: Math.max(1, Math.ceil((width * height * camera.k ** 2) / 17000));
		let subfolderLabels = 0;
		for (let i = 0; i < nodes.length; i++) {
			const node = nodes[i];
			const active = i === 0 && !!selected;
			const subfolder = node.kind === 'folder' && node.depth > 1;
			if (subfolder && subfolderLabels >= subfolderLabelLimit) continue;
			const x = camera.applyX(node.x * kx);
			const y = camera.applyY(top + node.y * ky);
			if (x < 0 || y < 0 || x > width || y > height) continue;
			const text = active && node.kind === 'folder' ? node.id : nameOf(node);
			if (!text) continue;
			const note = node.kind === 'note';
			if (
				note &&
				!active &&
				namedNotes.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < noteSpacing ** 2)
			)
				continue;
			const fontSize = active || node.kind === 'root' ? 15 : node.depth === 1 ? 12 : 11;
			const w = Math.min(width - 8, text.length * fontSize * 0.59 + 6);
			const h = fontSize + 4;
			const left = Math.min(Math.max(4, x - w / 2), width - 4 - w);
			let above = y - h - 4;
			const offsets = active || node.depth <= 1 ? [0, h + 9, -h, 2 * h + 9] : [0, h + 9];
			const offset = offsets.find(
				(dy) =>
					above + dy >= 0 &&
					above + dy + h <= height &&
					!occupied.some(
						(b) =>
							left < b.x + b.w && left + w > b.x && above + dy < b.y + b.h && above + dy + h > b.y
					)
			);
			if (offset === undefined && !active) continue;
			above = Math.max(0, Math.min(height - h, above + (offset ?? 0)));
			occupied.push({ x: left, y: above, w, h });
			const label = document.createElementNS(svgNamespace, 'text');
			label.setAttribute('x', String(left + w / 2));
			label.setAttribute('y', String(above + fontSize));
			label.setAttribute('text-anchor', 'middle');
			label.setAttribute('font-size', String(fontSize));
			label.setAttribute('font-weight', active || node.depth <= 1 ? '650' : '450');
			if (note) {
				namedNotes.push({ x, y });
				if (!active) label.setAttribute('opacity', String(noteOpacity));
			}
			if (subfolder) {
				subfolderLabels++;
				if (!active)
					label.setAttribute(
						'fill',
						`color-mix(in srgb, ${branchColor(node)} 36%, var(--color-text))`
					);
			}
			if (active) label.setAttribute('class', 'tree-hover-label');
			label.textContent = text;
			fragment.appendChild(label);
		}
		labels.replaceChildren(fragment);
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
		const detail = Math.max(0, Math.min(1, (camera.k - 1) / 2));
		plot.style.setProperty('--note-edge-visibility', detail > 0 ? 'visible' : 'hidden');
		plot.style.setProperty('--tree-detail', String(detail));
		const growth = Math.max(0.7, Math.min(1.9, Math.sqrt(camera.k))) / camera.k;
		plot.style.setProperty('--tree-hit-width', (camera.k > 2 || notes.length < 200 ? 8 : 3) + 'px');
		plot.style.setProperty('--tree-rx', growth / kx + 'px');
		plot.style.setProperty('--tree-ry', growth / ky + 'px');
	}
	function resize() {
		const nextWidth = Math.max(1, graph.clientWidth),
			nextHeight = Math.max(1, graph.clientHeight);
		// Preserve the focal position when resizing an already panned or zoomed map.
		const cx = camera.invertX(width / 2) / kx;
		const cy = (camera.invertY(height / 2) - top) / ky;
		width = nextWidth;
		height = nextHeight;
		top = Math.min(40, height * 0.1);
		kx = width / tree.width;
		ky = Math.max(1, height - 2 * top) / tree.height;
		plot.setAttribute('transform', `translate(0,${top}) scale(${kx},${ky})`);
		const next =
			camera.k === 1 && camera.x === 0 && camera.y === 0
				? zoomIdentity
				: zoomIdentity
						.translate(width / 2 - cx * kx * camera.k, height / 2 - (cy * ky + top) * camera.k)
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
				const x = focused.x * kx,
					y = top + focused.y * ky;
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
	graph.dataset.graphFolders = String(folders.length - 1);
	graph.dataset.graphLinks = String(tree.edges.length);
	graph.dataset.graphReady = 'true';
	return () => {
		observer.disconnect();
		cancelAnimationFrame(pending);
		selection.on('.zoom', null).on('.tree', null);
		svg.remove();
	};
}
