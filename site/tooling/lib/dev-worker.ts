import { spawn } from 'node:child_process';
import path from 'node:path';

const detached = process.platform !== 'win32';

export function signalDevWorkerGroup(pid: number | undefined, signal: NodeJS.Signals) {
	if (!detached || !pid || pid <= 1) return false;
	try {
		return process.kill(-pid, signal);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
		return false;
	}
}

export function spawnDevWorker(site: string, script: string, ...args: string[]) {
	const child = spawn('bun', [path.join(site, 'tooling', script), ...args], {
		cwd: site,
		detached,
		stdio: ['ignore', 'inherit', 'inherit', 'ipc']
	});
	let stopped = false;
	let timeout: ReturnType<typeof setTimeout> | undefined;
	function signal(kind: NodeJS.Signals) {
		if (!signalDevWorkerGroup(child.pid, kind)) child.kill(kind);
	}
	child.once('exit', () => {
		stopped = true;
		clearTimeout(timeout);
		signalDevWorkerGroup(child.pid, 'SIGKILL');
	});
	return {
		child,
		stop() {
			if (stopped || !child.pid) return;
			stopped = true;
			signal('SIGTERM');
			timeout = setTimeout(() => signal('SIGKILL'), 2000);
		}
	};
}

export type DevWorker = ReturnType<typeof spawnDevWorker>;
