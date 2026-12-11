import type { FolderInspection } from './folder-inspection';
import type { FolderTreeNode } from './folder-layout';

type HighlightRelation = 'selected' | 'parent' | 'child';
const sourceClass = { selected: 'is-traced', parent: 'is-traced', child: 'is-member' } as const;
const svgNamespace = 'http://www.w3.org/2000/svg';
export const folderHoverDurationMs = 200;

function copyMarker(mark: SVGElement, relation: HighlightRelation) {
	const marker = mark.querySelector('ellipse')!.cloneNode(false) as SVGEllipseElement;
	marker.setAttribute('transform', mark.getAttribute('transform')!);
	marker.dataset.relation = relation;
	if (relation === 'parent') {
		marker.setAttribute('fill', 'var(--color-bg)');
		marker.setAttribute('stroke', 'var(--color-accent)');
		marker.setAttribute('stroke-width', '2.75');
	}
	return marker;
}

function copyEdge(source: SVGPathElement, relation: HighlightRelation) {
	const edge = document.createElementNS(svgNamespace, 'path');
	edge.dataset.relation = relation;
	edge.setAttribute('d', source.getAttribute('d')!);
	if (relation === 'parent') {
		edge.setAttribute('stroke', 'var(--color-accent)');
		edge.setAttribute('stroke-width', '3');
	} else {
		edge.setAttribute('stroke', source.getAttribute('stroke')!);
		edge.setAttribute('stroke-width', '1.75');
		edge.setAttribute('stroke-dasharray', '4 3');
	}
	edge.setAttribute('vector-effect', 'non-scaling-stroke');
	return edge;
}

export function createFolderHighlight(
	overlay: SVGGElement,
	marks: ReadonlyMap<FolderTreeNode, SVGElement>,
	incomingPaths: ReadonlyMap<FolderTreeNode, SVGPathElement>
) {
	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
	const departing = new Map<Animation, SVGGElement>();
	let highlighted = new Map<SVGElement, HighlightRelation>();
	let activeLayer: SVGGElement | undefined;
	let fadeIn: Animation | undefined;

	function inspectedElements(inspection: FolderInspection | undefined) {
		const elements = new Map<SVGElement, HighlightRelation>();
		if (inspection) {
			elements.set(marks.get(inspection.selected)!, 'selected');
			if (inspection.parent) {
				elements.set(marks.get(inspection.parent)!, 'parent');
				elements.set(incomingPaths.get(inspection.selected)!, 'parent');
			}
			for (const child of inspection.directChildren) {
				elements.set(marks.get(child)!, 'child');
				elements.set(incomingPaths.get(child)!, 'child');
			}
		}
		return elements;
	}

	function drawLayer(elements: ReadonlyMap<SVGElement, HighlightRelation>) {
		const layer = document.createElementNS(svgNamespace, 'g');
		layer.dataset.hoverNeighbors = '';
		const edges = document.createElementNS(svgNamespace, 'g');
		edges.setAttribute('fill', 'none');
		layer.append(edges);
		for (const [source, relation] of elements) {
			if (source instanceof SVGPathElement) edges.append(copyEdge(source, relation));
			else layer.append(copyMarker(source, relation));
		}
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
			duration: folderHoverDurationMs * opacity,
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
		for (const [element, relation] of highlighted)
			if (next.get(element) !== relation) element.classList.remove(sourceClass[relation]);
		for (const [element, relation] of next)
			if (highlighted.get(element) !== relation) element.classList.add(sourceClass[relation]);
		highlighted = next;

		if (activeLayer) retireLayer(activeLayer);
		activeLayer = inspection ? drawLayer(next) : undefined;
		if (activeLayer && !reducedMotion.matches)
			fadeIn = activeLayer.animate([{ opacity: 0 }, { opacity: 1 }], {
				duration: folderHoverDurationMs,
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
