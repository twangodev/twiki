import { availableParallelism } from 'node:os';
import path from 'node:path';
import type { CourseFile } from '../../src/lib/files';
import { runConcurrently } from './concurrency';
import { runJsonWorker } from './json-worker';

export type HistoryJob = {
	repo: string;
	output: string;
	cache: string;
	files: { file: CourseFile; source: string }[];
};

async function runHistoryWorker(job: HistoryJob, signal: AbortSignal) {
	const output = await runJsonWorker(
		{ binary: 'bun', args: [path.join(import.meta.dirname, 'history-worker.ts')], signal },
		job
	);
	return JSON.parse(output) as { histories: (string | null)[]; outputs: string[] };
}

export async function buildHistories(
	jobs: HistoryJob[],
	retain: (job: HistoryJob, file: string) => void
) {
	if (!jobs.length) return;
	const requested = Number(process.env.HISTORY_WORKERS ?? Math.min(8, availableParallelism()));
	if (!Number.isInteger(requested) || requested < 1 || requested > 48)
		throw new Error('HISTORY_WORKERS must be an integer from 1 to 48');
	const started = performance.now();
	const workers = Math.min(requested, jobs.length);
	await runConcurrently(
		jobs,
		async (job, signal) => {
			const result = await runHistoryWorker(job, signal);
			job.files.forEach(({ file }, i) => {
				file.history = result.histories[i] ?? undefined;
			});
			for (const output of result.outputs) retain(job, output);
		},
		workers
	);
	console.log(
		`history: ${jobs.length} courses with ${workers} workers in ${((performance.now() - started) / 1000).toFixed(2)}s`
	);
}
