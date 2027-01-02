import { availableParallelism } from 'node:os';

export const renderConcurrency = Math.min(4, availableParallelism());

export async function runConcurrently<T>(
	items: readonly T[],
	run: (item: T, signal: AbortSignal) => Promise<void>,
	limit = renderConcurrency
) {
	const pending = items.values();
	const controller = new AbortController();
	async function worker() {
		try {
			for (const item of pending) {
				if (controller.signal.aborted) return;
				await run(item, controller.signal);
			}
		} catch (error) {
			controller.abort(error);
		}
	}
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
	controller.signal.throwIfAborted();
}
