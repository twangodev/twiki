import { Group as TweenGroup, Tween as Tweened } from '@tweenjs/tween.js';
import { drag } from 'd3-drag';
import {
	forceCenter,
	forceCollide,
	forceLink,
	forceManyBody,
	forceSimulation,
	type SimulationLinkDatum,
	type SimulationNodeDatum
} from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { Application, Circle, Container, Graphics, GraphicsContext, Text } from 'pixi.js';
import { getVisited, graphNodeFolder, type GraphConfig, type GraphData } from './graph-data';
import { canvasPosition, orderedGraphElements } from './graph-model';

type GraphicsInfo = {
	color: string;
	gfx: Graphics;
	alpha: number;
	active: boolean;
};

type NodeData = {
	id: string;
	text: string;
	folder: string;
} & SimulationNodeDatum;

type LinkData = {
	source: NodeData;
	target: NodeData;
} & SimulationLinkDatum<NodeData>;

type LinkRenderData = GraphicsInfo & {
	simulationData: LinkData;
};

type NodeRenderData = GraphicsInfo & {
	simulationData: NodeData;
	label: Text;
};

type TweenNode = {
	update: (time: number) => void;
	stop: () => void;
};

/**
 * Quartz reads its theme palette straight off :root (--secondary, --tertiary,
 * --gray, --light, --lightgray, --dark, --bodyFont). This site's tokens
 * (site/src/routes/layout.css) play the equivalent roles:
 *
 *   --secondary (current node)           → --color-accent
 *   --tertiary  (visited node, tag ring) → accent softened toward muted
 *   --gray      (unvisited node fill)    → --color-muted
 *   --light     (tag node fill)          → --color-bg
 *   --lightgray (link lines)             → --color-subtle
 *   --dark      (label text)             → --color-text
 *   --bodyFont                           → body font-family
 *
 * Colors are resolved through a probe element so any CSS color syntax the
 * tokens use ends up as an rgb() string pixi can parse.
 */
function resolveThemeColors() {
	const probe = document.createElement('span');
	probe.style.position = 'absolute';
	probe.style.visibility = 'hidden';
	document.body.appendChild(probe);
	const resolve = (expr: string): string => {
		probe.style.color = '';
		probe.style.color = expr;
		return getComputedStyle(probe).color;
	};
	// channel-wise mix of two resolved rgb()/rgba() strings
	const mix = (a: string, b: string, t: number): string => {
		const pa = a.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
		const pb = b.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
		const c = [0, 1, 2].map((i) => Math.round((pa[i] ?? 0) * (1 - t) + (pb[i] ?? 0) * t));
		return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
	};
	const accent = resolve('var(--color-accent)');
	const muted = resolve('var(--color-muted)');
	const text = resolve('var(--color-text)');
	const map = {
		'--secondary': accent,
		'--tertiary': mix(accent, muted, 0.4),
		'--gray': muted,
		'--light': resolve('var(--color-bg)'),
		'--lightgray': resolve('var(--color-subtle)'),
		'--dark': text,
		'--bodyFont': getComputedStyle(document.body).fontFamily
	};
	probe.remove();
	return map;
}

export async function renderGraph(
	graph: HTMLElement,
	fullData: GraphData,
	slug: string | undefined,
	cfg: GraphConfig,
	navigate: (id: string) => void
): Promise<() => void> {
	const visited = getVisited();
	graph.replaceChildren();
	graph.dataset.graphReady = 'false';

	const {
		drag: enableDrag,
		zoom: enableZoom,
		scale,
		repelForce,
		centerForce,
		linkDistance,
		fontSize,
		opacityScale,
		removeTags,
		showTags,
		focusOnHover,
		centerCurrentNode
	} = cfg;
	const data = new Map(fullData.nodes.map((n) => [n.id, n]));
	const tweens = new Map<string, TweenNode>();
	const selected = orderedGraphElements(fullData, slug, {
		depth: cfg.depth,
		showTags,
		removeTags
	});
	const nodes: NodeData[] = selected.nodeIds.map((url) => {
		const page = data.get(url);
		const text = page?.title ?? '#' + url.slice('tags/'.length);
		return {
			id: url,
			text,
			folder: page ? graphNodeFolder(page) : ''
		};
	});
	const nodeById = new Map(nodes.map((n) => [n.id, n]));
	const graphData: { nodes: NodeData[]; links: LinkData[] } = {
		nodes,
		links: selected.links.map((l) => ({
			source: nodeById.get(l.source)!,
			target: nodeById.get(l.target)!
		}))
	};
	const degrees = new Map<string, number>();
	for (const { source, target } of graphData.links) {
		degrees.set(source.id, (degrees.get(source.id) ?? 0) + 1);
		if (source.id !== target.id) degrees.set(target.id, (degrees.get(target.id) ?? 0) + 1);
	}
	const centeredNode = centerCurrentNode && slug !== undefined ? nodeById.get(slug) : undefined;
	if (centeredNode) {
		centeredNode.fx = 0;
		centeredNode.fy = 0;
	}

	let width = graph.offsetWidth;
	const previewHeight = Number.parseFloat(
		getComputedStyle(graph).getPropertyValue('--graph-preview-height')
	);
	let height = Math.max(graph.offsetHeight, previewHeight || 1);

	const simulation = forceSimulation<NodeData>(nodes)
		.force('charge', forceManyBody().strength(-100 * repelForce))
		.force('center', forceCenter().strength(centerForce))
		.force('link', forceLink(graphData.links).distance(linkDistance))
		.force('collide', forceCollide<NodeData>((n) => nodeRadius(n)).iterations(3));

	// precompute style prop strings as pixi doesn't support css variables
	const computedStyleMap = resolveThemeColors();

	const color = (d: NodeData) => {
		const isCurrent = d.id === slug;
		if (isCurrent) {
			return computedStyleMap['--secondary'];
		} else if (visited.has(d.id) || !data.has(d.id)) {
			return computedStyleMap['--tertiary'];
		} else {
			return computedStyleMap['--gray'];
		}
	};

	function nodeRadius(d: NodeData) {
		return 2 + Math.sqrt(degrees.get(d.id) ?? 0);
	}

	let hoveredNodeId: string | null = null;
	const linkRenderData: LinkRenderData[] = [];
	const nodeRenderData: NodeRenderData[] = [];
	const nodeRenderById = new Map<string, NodeRenderData>();
	const incidentLinks = new Map<string, LinkRenderData[]>();
	let activeLinks: LinkRenderData[] = [];
	let activeNodes: NodeRenderData[] = [];
	function updateHoverInfo(newHoveredId: string | null) {
		hoveredNodeId = newHoveredId;
		for (const link of activeLinks) link.active = false;
		for (const node of activeNodes) node.active = false;
		activeLinks = newHoveredId === null ? [] : (incidentLinks.get(newHoveredId) ?? []);
		activeNodes = [];
		const hovered = newHoveredId === null ? undefined : nodeRenderById.get(newHoveredId);
		if (hovered) {
			hovered.active = true;
			activeNodes.push(hovered);
		}
		for (const link of activeLinks) {
			link.active = true;
			for (const endpoint of [link.simulationData.source, link.simulationData.target]) {
				const node = nodeRenderById.get(endpoint.id)!;
				if (!node.active) {
					node.active = true;
					activeNodes.push(node);
				}
			}
		}
	}

	let dragStartTime = 0;
	let dragging = false;

	function animateChanges(key: string, duration: number, update: (progress: number) => void) {
		tweens.get(key)?.stop();
		const group = new TweenGroup();
		const progress = { value: 0 };
		group.add(
			new Tweened(progress).to({ value: 1 }, duration).onUpdate(() => update(progress.value))
		);
		group.getAll().forEach((tween) => tween.start());
		tweens.set(key, {
			update: group.update.bind(group),
			stop() {
				group.getAll().forEach((tween) => tween.stop());
			}
		});
	}

	function renderLinks() {
		const changes: { link: LinkRenderData; start: number; end: number }[] = [];
		for (const link of linkRenderData) {
			const end = hoveredNodeId ? (link.active ? 1 : 0.16) : restingLinkAlpha;
			const color = link.active ? computedStyleMap['--gray'] : restingLinkColor;
			if (link.color !== color) {
				link.color = color;
				link.gfx.tint = color;
			}
			if (link.alpha !== end) changes.push({ link, start: link.alpha, end });
		}
		animateChanges('link', 200, (progress) => {
			for (const { link, start, end } of changes) {
				link.alpha = start + (end - start) * progress;
				link.gfx.alpha = link.alpha;
			}
		});
	}

	let currentTransform = zoomIdentity;
	const labelFontSize = Math.max(11, fontSize * 15);
	const restingLinkAlpha = 1;
	const restingLinkColor = computedStyleMap['--lightgray'];
	const scaledLabels = new Set<NodeRenderData>();
	function renderLabels() {
		const hovered = hoveredNodeId === null ? undefined : nodeRenderById.get(hoveredNodeId);
		const candidates = new Set(scaledLabels);
		if (hovered) candidates.add(hovered);
		scaledLabels.clear();
		if (hovered) scaledLabels.add(hovered);
		const changes = [...candidates].map((node) => {
			const label = node.label;
			const targetScale = (node === hovered ? 1.1 : 1) / scale;
			if (label.scale.x !== targetScale || label.scale.y !== targetScale) scaledLabels.add(node);
			return {
				label,
				startAlpha: label.alpha,
				endAlpha: node === hovered ? 1 : label.alpha,
				startX: label.scale.x,
				startY: label.scale.y,
				targetScale,
				animateAlpha: node === hovered
			};
		});
		animateChanges('label', 100, (progress) => {
			for (const change of changes) {
				if (change.animateAlpha) {
					change.label.alpha = change.startAlpha + (change.endAlpha - change.startAlpha) * progress;
				}
				change.label.scale.set(
					change.startX + (change.targetScale - change.startX) * progress,
					change.startY + (change.targetScale - change.startY) * progress
				);
			}
		});
	}

	function renderNodes() {
		const changes: { node: NodeRenderData; start: number; end: number }[] = [];
		for (const node of nodeRenderData) {
			const end = hoveredNodeId !== null && focusOnHover && !node.active ? 0.2 : 1;
			if (node.gfx.alpha !== end) changes.push({ node, start: node.gfx.alpha, end });
		}
		animateChanges('hover', 200, (progress) => {
			for (const { node, start, end } of changes) {
				node.gfx.alpha = start + (end - start) * progress;
			}
		});
	}

	function renderPixiFromD3() {
		renderNodes();
		renderLinks();
		renderLabels();
		tweenUntil = performance.now() + 220;
		requestFrame();
	}

	tweens.forEach((tween) => tween.stop());
	tweens.clear();

	const app = new Application();
	await app.init({
		width,
		height,
		antialias: true,
		autoStart: false,
		autoDensity: true,
		backgroundAlpha: 0,
		preference: 'webgl',
		resolution: window.devicePixelRatio,
		eventMode: 'static'
	});
	graph.appendChild(app.canvas);

	let destroyed = false;
	let animationFrame = 0;
	let geometryDirty = true;
	let tweenUntil = 0;
	function requestFrame() {
		if (!destroyed && !animationFrame) animationFrame = requestAnimationFrame(animate);
	}

	const stage = app.stage;
	stage.interactive = false;
	stage.sortableChildren = true;

	const labelsContainer = new Container<Text>({ zIndex: 3, isRenderGroup: true });
	const nodesContainer = new Container<Graphics>({ zIndex: 2, isRenderGroup: true });
	const linkContainer = new Container<Graphics>({ zIndex: 1, isRenderGroup: true });
	stage.addChild(nodesContainer, labelsContainer, linkContainer);

	for (const n of graphData.nodes) {
		const nodeId = n.id;

		const label = new Text({
			interactive: false,
			eventMode: 'none',
			text: n.text,
			alpha: n === centeredNode ? 1 : 0,
			anchor: { x: 0.5, y: 1.2 },
			style: {
				fontSize: labelFontSize,
				align: 'center',
				stroke: { color: computedStyleMap['--light'], width: 2 },
				fill: computedStyleMap['--dark'],
				fontFamily: computedStyleMap['--bodyFont']
			},
			resolution: window.devicePixelRatio * 2
		});
		label.scale.set(1 / scale);

		let oldLabelOpacity = 0;
		const isTagNode = !data.has(nodeId);
		const gfx = new Graphics({
			interactive: true,
			label: nodeId,
			eventMode: 'static',
			hitArea: new Circle(0, 0, nodeRadius(n)),
			cursor: 'pointer'
		})
			.circle(0, 0, nodeRadius(n))
			.fill({ color: isTagNode ? computedStyleMap['--light'] : color(n) })
			.on('pointerover', (e) => {
				updateHoverInfo(e.target.label);
				oldLabelOpacity = label.alpha;
				if (n.folder && n !== centeredNode) label.text = n.text + '\n' + n.folder;
				label.visible = true;
				if (!dragging) {
					renderPixiFromD3();
				}
			})
			.on('pointerleave', () => {
				updateHoverInfo(null);
				label.text = n.text;
				label.alpha = oldLabelOpacity;
				requestFrame();
				if (!dragging) {
					renderPixiFromD3();
				}
			});

		if (isTagNode) {
			gfx.stroke({ width: 2, color: computedStyleMap['--tertiary'] });
		}

		nodesContainer.addChild(gfx);
		labelsContainer.addChild(label);

		const nodeRenderDatum: NodeRenderData = {
			simulationData: n,
			gfx,
			label,
			color: color(n),
			alpha: 1,
			active: false
		};

		nodeRenderData.push(nodeRenderDatum);
		nodeRenderById.set(nodeId, nodeRenderDatum);
	}

	const linkContext = new GraphicsContext()
		.moveTo(0, 0)
		.lineTo(1, 0)
		.stroke({ width: 1, color: 'white' });
	for (const l of graphData.links) {
		const gfx = new Graphics({
			context: linkContext,
			interactive: false,
			eventMode: 'none',
			tint: restingLinkColor,
			alpha: restingLinkAlpha
		});
		linkContainer.addChild(gfx);

		const linkRenderDatum: LinkRenderData = {
			simulationData: l,
			gfx,
			color: restingLinkColor,
			alpha: restingLinkAlpha,
			active: false
		};

		linkRenderData.push(linkRenderDatum);
		for (const id of new Set([l.source.id, l.target.id])) {
			const links = incidentLinks.get(id);
			if (links) links.push(linkRenderDatum);
			else incidentLinks.set(id, [linkRenderDatum]);
		}
	}

	let localSpacing = 1;
	if (enableDrag) {
		select<HTMLCanvasElement, NodeData | undefined>(app.canvas).call(
			drag<HTMLCanvasElement, NodeData | undefined>()
				.container(() => app.canvas)
				.subject(() => (hoveredNodeId === null ? undefined : nodeById.get(hoveredNodeId)))
				.on('start', function dragstarted(event) {
					if (!event.active) simulation.alphaTarget(1).restart();
					event.subject.fx = event.subject.x;
					event.subject.fy = event.subject.y;
					event.subject.__initialDragPos = {
						x: event.subject.x,
						y: event.subject.y,
						fx: event.subject.fx,
						fy: event.subject.fy
					};
					dragStartTime = Date.now();
					dragging = true;
				})
				.on('drag', function dragged(event) {
					const initPos = event.subject.__initialDragPos;
					event.subject.fx =
						initPos.x + (event.x - initPos.x) / (currentTransform.k * localSpacing);
					event.subject.fy =
						initPos.y + (event.y - initPos.y) / (currentTransform.k * localSpacing);
				})
				.on('end', function dragended(event) {
					if (!event.active) simulation.alphaTarget(0);
					if (event.subject === centeredNode) {
						event.subject.fx = 0;
						event.subject.fy = 0;
					} else {
						event.subject.fx = null;
						event.subject.fy = null;
					}
					dragging = false;

					// if the time between mousedown and mouseup is short, we consider it a click
					if (Date.now() - dragStartTime < 500) {
						navigate(event.subject.id);
					}
				})
		);
	} else {
		for (const node of nodeRenderData) {
			let down: { x: number; y: number } | undefined;
			node.gfx.on('pointerdown', (event) => {
				down = { x: event.global.x, y: event.global.y };
			});
			node.gfx.on('pointertap', (event) => {
				if (down && Math.hypot(event.global.x - down.x, event.global.y - down.y) < 5) {
					navigate(node.simulationData.id);
				}
				down = undefined;
			});
		}
	}

	let userTransformed = false;
	let zoomController: ZoomBehavior<HTMLCanvasElement, NodeData> | undefined;
	if (enableZoom) {
		zoomController = zoom<HTMLCanvasElement, NodeData>()
			.filter((event: Event) => {
				// Keep ordinary scrolling available over the inline graph.
				if (event.type === 'wheel') {
					if (graph.dataset.expanded === 'true') return true;
					const we = event as WheelEvent;
					return we.ctrlKey || we.metaKey;
				}
				return !(event as MouseEvent).button;
			})
			.extent((): [[number, number], [number, number]] => [
				[0, 0],
				[width, height]
			])
			.scaleExtent([0.25, 4])
			.on('zoom', ({ transform, sourceEvent }) => {
				if (sourceEvent) userTransformed = true;
				if (currentTransform.k !== transform.k) geometryDirty = true;
				currentTransform = transform;
				stage.scale.set(transform.k, transform.k);
				stage.position.set(transform.x, transform.y);

				// zoom adjusts opacity of labels too
				const scale = transform.k * opacityScale;
				const scaleOpacity = Math.max((scale - 1) / 3.75, 0);
				for (const node of nodeRenderData) {
					if (
						!node.active &&
						node.simulationData !== centeredNode &&
						graph.dataset.expanded !== 'true'
					)
						node.label.alpha = Math.min(1, scaleOpacity);
				}
				geometryDirty = true;
				requestFrame();
			});
		const canvas = select<HTMLCanvasElement, NodeData>(app.canvas);
		canvas.call(zoomController);
	}

	// Resize the existing Pixi canvas, keeping the simulation and zoom alive.
	const resizeObserver = new ResizeObserver(() => {
		const nextWidth = graph.clientWidth;
		const nextHeight = graph.clientHeight;
		if (!nextWidth || !nextHeight || (nextWidth === width && nextHeight === height)) return;
		const { x, y, k } = currentTransform;
		const centerFactor = 1 - k;
		const nextTransform = zoomIdentity
			.translate(
				x + ((nextWidth - width) * centerFactor) / 2,
				y + ((nextHeight - height) * centerFactor) / 2
			)
			.scale(k);
		width = nextWidth;
		height = nextHeight;
		app.renderer.resize(width, height);
		geometryDirty = true;
		requestFrame();
		if (zoomController)
			select<HTMLCanvasElement, NodeData>(app.canvas).call(zoomController.transform, nextTransform);
	});
	resizeObserver.observe(graph);

	// Prioritize the focus and its nearest neighbours, keeping unlabelled dots available on hover.
	function placeLocalLabels() {
		const occupied: { left: number; top: number; right: number; bottom: number }[] = [];
		for (const { label, gfx, simulationData } of nodeRenderData) {
			if (simulationData.id === hoveredNodeId) continue;
			const x = currentTransform.applyX(gfx.x);
			const y = currentTransform.applyY(gfx.y);
			const focused = simulationData === centeredNode;
			if (!focused && (occupied.length >= 35 || y < 55 || y > height - 32 || x < 0 || x > width)) {
				label.alpha = 0;
				continue;
			}
			const halfWidth = (label.width * currentTransform.k) / 2 + 4;
			const left = x - halfWidth,
				right = x + halfWidth;
			const top = y - label.height * currentTransform.k * 1.2 - 3,
				bottom = y;
			const intersects = occupied.some(
				(b) => left < b.right && right > b.left && top < b.bottom && bottom > b.top
			);
			if (focused || (!intersects && left >= 1 && right <= width - 1)) {
				occupied.push({ left, top, right, bottom });
				label.alpha = focused ? 1 : 0.85;
			} else label.alpha = 0;
		}
	}

	function drawFrame(time: number) {
		tweens.forEach((t) => t.update(time));
		if (geometryDirty) {
			const expanded = graph.dataset.expanded === 'true';
			if (expanded && !userTransformed && !dragging) {
				let extentX = 1;
				let extentY = 1;
				for (const node of nodes) {
					extentX = Math.max(extentX, Math.abs(node.x ?? 0));
					extentY = Math.max(extentY, Math.abs(node.y ?? 0));
				}
				localSpacing = Math.max(
					0.01,
					Math.min(12, (width * 0.4) / extentX, (height * 0.36) / extentY)
				);
			} else if (!expanded) localSpacing = 1;
			for (const n of nodeRenderData) {
				const { x, y } = n.simulationData;
				const position = canvasPosition(
					x === undefined ? x : x * localSpacing,
					y === undefined ? y : y * localSpacing,
					width,
					height
				);
				if (!position) continue;
				n.gfx.position.set(position.x, position.y);
				if (n.simulationData === centeredNode) {
					graph.dataset.graphCurrentX = String(position.x);
					graph.dataset.graphCurrentY = String(position.y);
				}
				n.label.position.set(position.x, position.y);
			}

			for (const l of linkRenderData) {
				const { source, target } = l.simulationData;
				const dx = (target.x! - source.x!) * localSpacing;
				const dy = (target.y! - source.y!) * localSpacing;
				const length = Math.hypot(dx, dy);
				l.gfx.renderable = length > 0;
				l.gfx.position.set(
					source.x! * localSpacing + width / 2,
					source.y! * localSpacing + height / 2
				);
				l.gfx.rotation = Math.atan2(dy, dx);
				l.gfx.scale.set(length, 1);
			}
			if (expanded) placeLocalLabels();
			else if (!userTransformed) {
				for (const node of nodeRenderData)
					if (node.simulationData.id !== hoveredNodeId)
						node.label.alpha = node.simulationData === centeredNode ? 1 : 0;
			}
			geometryDirty = false;
		}
		app.renderer.render(stage);
	}

	function animate(time: number) {
		animationFrame = 0;
		if (destroyed) return;
		drawFrame(time);
		if (time < tweenUntil) requestFrame();
	}

	simulation.on('tick.render', () => {
		geometryDirty = true;
		requestFrame();
	});
	// Draw immediately even if animation frames are throttled in a background tab.
	drawFrame(performance.now());
	graph.dataset.graphReady = 'true';
	graph.dataset.graphNodes = String(nodeRenderData.length);
	graph.dataset.graphFolders = '0';
	graph.dataset.graphLinks = String(linkRenderData.length);

	return () => {
		if (destroyed) return;
		destroyed = true;
		resizeObserver.disconnect();
		cancelAnimationFrame(animationFrame);
		tweens.forEach((t) => t.stop());
		tweens.clear();
		simulation.stop();
		app.destroy({ removeView: true, releaseGlobalResources: false }, { children: true });
		linkContext.destroy();
	};
}
