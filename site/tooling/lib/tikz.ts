import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

declare module 'hast' {
	interface Data {
		tikz?: { note: string; location: string; source: string; alt?: string | null };
	}
}

export const maxTikzBatchSize = 32;
const workerArgs = [
	'--max-old-space-size=256',
	fileURLToPath(new URL('./tikz-worker.js', import.meta.url))
];
const maxSourceBytes = 64 * 1024;
const maxResponseBytes = 2 * 1024 * 1024 + 1;
const timeout = 15_000;
const timeoutMessage = 'TikZ rendering exceeded 15 seconds';

function encodeSource(source: string) {
	if (Buffer.byteLength(source) > maxSourceBytes) throw new Error('TikZ source exceeds 64 KiB');
	return JSON.stringify(source) + '\n';
}

function parseResponse(output: string) {
	if (!output.startsWith('<svg ') || output.indexOf('\0') !== output.length - 1)
		throw new Error('TikZ rendering failed');
	return output.slice(0, -1);
}

export function renderTikz(source: string): string {
	const result = spawnSync('node', workerArgs, {
		input: encodeSource(source),
		encoding: 'utf8',
		env: { PATH: process.env.PATH },
		timeout,
		killSignal: 'SIGKILL',
		maxBuffer: maxResponseBytes
	});
	if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT')
		throw new Error(timeoutMessage);
	if (result.error) throw result.error;
	if (result.status !== 0) throw new Error(result.stderr.trim() || 'TikZ rendering failed');
	return parseResponse(result.stdout);
}

export class TikzRenderError extends Error {
	readonly index: number;

	constructor(index: number, cause: unknown) {
		super(cause instanceof Error ? cause.message : String(cause), { cause });
		this.index = index;
	}
}

function startWorker(index: number) {
	try {
		return spawn('node', workerArgs, { env: { PATH: process.env.PATH } });
	} catch (error) {
		throw new TikzRenderError(index, error);
	}
}

async function readSvg(reader: AsyncIterator<Buffer>) {
	const chunks: Buffer[] = [];
	let size = 0;
	while (true) {
		const { value, done } = await reader.next();
		if (done) return;
		size += value.byteLength;
		if (size > maxResponseBytes) throw new Error('TikZ output exceeds 2 MiB');
		chunks.push(value);
		if (value.at(-1) === 0) return parseResponse(Buffer.concat(chunks, size).toString());
	}
}

export async function renderTikzBatch(
	sources: readonly string[],
	onRendered: (source: string, svg: string) => void,
	signal?: AbortSignal
): Promise<void> {
	if (sources.length > maxTikzBatchSize) throw new RangeError('TikZ batch exceeds 32 sources');
	let index = 0;
	let retry = false;
	while (index < sources.length) {
		signal?.throwIfAborted();
		const end = retry ? index + 1 : sources.length;
		const child = startWorker(index);
		const closed = new Promise<number | null>((resolve) => child.once('close', resolve));
		const stop = () => {
			if (child.pid && !child.killed) child.kill('SIGKILL');
		};
		let diagnostic = '';
		const fail = (error: Error) => {
			diagnostic ||= error.message;
			stop();
		};
		child.on('error', fail);
		signal?.addEventListener('abort', stop, { once: true });
		let timedOut = false;
		const deadline = setTimeout(() => {
			timedOut = true;
			stop();
		}, timeout);
		try {
			await once(child, 'spawn', { signal });
			child.stdin.once('error', fail);
			child.stdout.once('error', fail);
			child.stderr.once('error', fail);
			child.stderr.setEncoding('utf8').on('data', (chunk) => {
				diagnostic = (diagnostic + chunk).slice(0, 4096);
			});
			const reader = child.stdout[Symbol.asyncIterator]();
			for (; index < end; index++) {
				signal?.throwIfAborted();
				deadline.refresh();
				const last = index + 1 === end;
				const input = encodeSource(sources[index]);
				if (last) child.stdin.end(input);
				else child.stdin.write(input);
				const svg = await readSvg(reader);
				if (timedOut) throw new Error(timeoutMessage);
				if (!svg || last) {
					const code = await closed;
					if (!svg || code !== 0) throw new Error(diagnostic.trim() || 'TikZ rendering failed');
				}
				signal?.throwIfAborted();
				onRendered(sources[index], svg);
			}
			retry = false;
		} catch (error) {
			signal?.throwIfAborted();
			if (!timedOut || retry) throw new TikzRenderError(index, timedOut ? timeoutMessage : error);
			retry = true;
		} finally {
			clearTimeout(deadline);
			signal?.removeEventListener('abort', stop);
			stop();
			if (child.pid) await closed;
		}
	}
}
