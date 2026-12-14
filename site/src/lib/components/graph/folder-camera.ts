import { select } from 'd3-selection';
import { zoom, zoomIdentity, ZoomTransform } from 'd3-zoom';

const cameraMotionMs = 150;
const keyboardPanPx = 60;

export function createFolderCamera(
	svg: SVGSVGElement,
	viewport: () => { width: number; height: number },
	onTransform: (transform: ZoomTransform, settled: boolean) => void
) {
	const selection = select<SVGSVGElement, unknown>(svg);
	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
	let current = zoomIdentity;
	let destination = current;
	let origin = current;
	let startedAt = 0;
	let lastFrameAt = 0;
	let duration = 0;
	let frame = 0;
	let gesturing = false;

	function present(transform: ZoomTransform) {
		current = transform;
		onTransform(transform, transform === destination && !gesturing);
	}

	function draw(time: number) {
		lastFrameAt = time;
		const elapsed = Math.max(0, time - startedAt);
		if (elapsed >= duration) {
			frame = 0;
			present(destination);
			return;
		}
		const progress = 1 - (1 - elapsed / duration) ** 3;
		const interpolate = (from: number, to: number) => from + (to - from) * progress;
		present(
			new ZoomTransform(
				interpolate(origin.k, destination.k),
				interpolate(origin.x, destination.x),
				interpolate(origin.y, destination.y)
			)
		);
		frame = requestAnimationFrame(draw);
	}

	const gestures = zoom<SVGSVGElement, unknown>()
		.extent((): [[number, number], [number, number]] => {
			const { width, height } = viewport();
			return [
				[0, 0],
				[width, height]
			];
		})
		.scaleExtent([0.5, 64])
		.duration(0)
		.on('end.camera', () => {
			if (!gesturing) return;
			gesturing = false;
			if (!frame) present(current);
		})
		.on('zoom.camera', ({ transform, sourceEvent }) => {
			destination = transform;
			const direct = sourceEvent?.type === 'mousemove' || sourceEvent?.type === 'touchmove';
			gesturing = direct || sourceEvent?.type === 'wheel';
			if (destination === current || reducedMotion.matches) {
				cancelAnimationFrame(frame);
				frame = 0;
				present(destination);
				return;
			}
			origin = current;
			startedAt = frame ? lastFrameAt : performance.now();
			lastFrameAt = startedAt;
			duration = direct ? 0 : cameraMotionMs;
			if (!frame) frame = requestAnimationFrame(draw);
		});

	function resetTo(transform: ZoomTransform) {
		current = transform;
		selection.call(gestures.transform, transform);
	}

	function beginDirectGesture() {
		if (frame) resetTo(current);
	}

	function applyMotionPreference() {
		if (reducedMotion.matches && frame) resetTo(destination);
	}

	function keydown(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const step = keyboardPanPx / destination.k;
		switch (event.key) {
			case '+':
			case '=':
				selection.call(gestures.scaleBy, 1.4);
				break;
			case '-':
				selection.call(gestures.scaleBy, 1 / 1.4);
				break;
			case 'Home':
				selection.call(gestures.transform, zoomIdentity);
				break;
			case 'ArrowLeft':
				selection.call(gestures.translateBy, step, 0);
				break;
			case 'ArrowRight':
				selection.call(gestures.translateBy, -step, 0);
				break;
			case 'ArrowUp':
				selection.call(gestures.translateBy, 0, step);
				break;
			case 'ArrowDown':
				selection.call(gestures.translateBy, 0, -step);
				break;
			default:
				return;
		}
		event.preventDefault();
	}

	selection
		.on('mousedown.camera touchstart.camera', beginDirectGesture, { capture: true })
		.on('keydown.camera', keydown)
		.call(gestures);
	reducedMotion.addEventListener('change', applyMotionPreference);

	return {
		get current() {
			return current;
		},
		resetTo,
		reveal(x: number, y: number) {
			const { width, height } = viewport();
			const [screenX, screenY] = destination.apply([x, y]);
			if (screenX < 5 || screenX > width - 5 || screenY < 5 || screenY > height - 5)
				selection.call(gestures.translateTo, x, y);
		},
		destroy() {
			cancelAnimationFrame(frame);
			gestures.on('.camera', null);
			selection.on('.zoom', null).on('.camera', null);
			reducedMotion.removeEventListener('change', applyMotionPreference);
		}
	};
}
