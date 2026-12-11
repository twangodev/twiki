import type { FolderInspection } from './folder-inspection';
import type { FolderTreeNode } from './folder-layout';

type HighlightRole = 'is-traced' | 'is-member';
const svgNamespace = 'http://www.w3.org/2000/svg';
const fadeDuration = 180;

function copyMarker(mark: SVGElement) {
	const marker = mark.querySelector('ellipse')!.cloneNode(false) as SVGEllipseElement;
	marker.setAttribute('transform', mark.getAttribute('transform')!);
	return marker;
}

function copyEdge(source: SVGPathElement, role: HighlightRole) {
	const edge = document.createElementNS(svgNamespace, 'path');
	edge.setAttribute('d', source.getAttribute('d')!);
	edge.setAttribute('stroke', source.getAttribute('stroke')!);
	edge.setAttribute('stroke-width', role === 'is-traced' ? '2' : '1.9');
	edge.setAttribute('vector-effect', 'non-scaling-stroke');
	return edge;
}

export function createFolderHighlight(
	overlay: SVGGElement,
	marks: ReadonlyMap<FolderTreeNode, SVGElement>,
	incomingPaths: ReadonlyMap<FolderTreeNode, SVGPathElement>,
	currentNote?: FolderTreeNode
) {
	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
	const departing = new Map<Animation, SVGGElement>();
	let highlighted = new Map<SVGElement, HighlightRole>();
	let activeLayer: SVGGElement | undefined;
	let fadeIn: Animation | undefined;

	function inspectedElements(inspection: FolderInspection | undefined) {
		const elements = new Map<SVGElement, HighlightRole>();
		function include(node: FolderTreeNode, role: HighlightRole, includeEdge: boolean) {
			elements.set(marks.get(node)!, role);
			const edge = includeEdge && incomingPaths.get(node);
			if (edge) elements.set(edge, role);
		}
		if (inspection) {
			for (const node of inspection.pathToRoot) include(node, 'is-traced', true);
			for (const node of inspection.branchFolders) include(node, 'is-member', true);
			for (const node of inspection.directNotes) include(node, 'is-member', false);
		}
		return elements;
	}

	function drawLayer(elements: ReadonlyMap<SVGElement, HighlightRole>) {
		const layer = document.createElementNS(svgNamespace, 'g');
		const edges = document.createElementNS(svgNamespace, 'g');
		edges.setAttribute('fill', 'none');
		layer.append(edges);
		for (const [source, role] of elements) {
			if (source instanceof SVGPathElement) edges.append(copyEdge(source, role));
			else layer.append(copyMarker(source));
		}
		const currentMark = currentNote && marks.get(currentNote);
		if (currentMark && !elements.has(currentMark)) layer.append(copyMarker(currentMark));
		overlay.append(layer);
		return layer;
	}

	function retireLayer(layer: SVGGElement) {
		const opacity = fadeIn ? (fadeIn.effect?.getComputedTiming().progress ?? 0) : 1;
		fadeIn?.cancel();
		fadeIn = undefined;
		if (reducedMotion.matches || opacity === 0) {
			layer.remove();
			return;
		}
		const fade = layer.animate([{ opacity }, { opacity: 0 }], {
			duration: fadeDuration * opacity,
			fill: 'both'
		});
		departing.set(fade, layer);
		fade.onfinish = () => {
			layer.remove();
			departing.delete(fade);
			fade.cancel();
		};
	}

	function render(inspection: FolderInspection | undefined) {
		const next = inspectedElements(inspection);
		for (const [element, role] of highlighted)
			if (next.get(element) !== role) element.classList.remove(role);
		for (const [element, role] of next)
			if (highlighted.get(element) !== role) element.classList.add(role);
		highlighted = next;

		if (activeLayer) retireLayer(activeLayer);
		activeLayer = inspection ? drawLayer(next) : undefined;
		if (activeLayer && !reducedMotion.matches)
			fadeIn = activeLayer.animate([{ opacity: 0 }, { opacity: 1 }], {
				duration: fadeDuration,
				easing: 'ease-out',
				fill: 'both'
			});
	}

	function finishFades() {
		fadeIn?.cancel();
		fadeIn = undefined;
		for (const [fade, layer] of departing) {
			fade.cancel();
			layer.remove();
		}
		departing.clear();
	}
	reducedMotion.addEventListener('change', finishFades);
	return {
		render,
		destroy() {
			reducedMotion.removeEventListener('change', finishFades);
			finishFades();
			overlay.replaceChildren();
		}
	};
}
