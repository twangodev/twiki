import { spawn } from 'node:child_process';

interface WorkerCommand {
	binary: string;
	args: string[];
	env?: NodeJS.ProcessEnv;
	signal?: AbortSignal;
}

export function runJsonWorker({ binary, args, env, signal }: WorkerCommand, input: unknown) {
	signal?.throwIfAborted();
	const data = JSON.stringify(input);
	return new Promise<string>((resolve, reject) => {
		const child = spawn(binary, args, { env, signal, killSignal: 'SIGKILL' });
		let stdout = '';
		let stderr = '';
		let failure: Error | undefined;
		function fail(error: Error) {
			failure ??= error;
			if (!child.pid) reject(failure);
			else if (!child.killed) child.kill('SIGKILL');
		}
		child.on('error', fail);
		child.once('close', (code, reason) => {
			if (failure) reject(failure);
			else if (code === 0) resolve(stdout);
			else reject(new Error(`${args.at(-1)} failed (${reason ?? code}): ${stderr.trim()}`));
		});
		child.once('spawn', () => {
			child.stdin.on('error', fail);
			child.stdout
				.setEncoding('utf8')
				.on('error', fail)
				.on('data', (text) => (stdout += text));
			child.stderr
				.setEncoding('utf8')
				.on('error', fail)
				.on('data', (text) => (stderr += text));
			child.stdin.end(data);
		});
	});
}
