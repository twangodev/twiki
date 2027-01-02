import { spawn } from 'node:child_process';
import path from 'node:path';

const detached = process.platform !== 'win32';
const activeGroups = new Set<number>();

export function signalDevWorkerGroup(pid: number | undefined, signal: NodeJS.Signals) {
	if (!detached || !pid || pid <= 1) return false;
	try {
		return process.kill(-pid, signal);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
		return false;
	}
}

function terminateGroups() {
	for (const pid of activeGroups) signalDevWorkerGroup(pid, 'SIGKILL');
}

function interrupt(signal: NodeJS.Signals) {
	terminateGroups();
	if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
}

function trackGroup(pid: number) {
	if (!activeGroups.size) {
		process.once('exit', terminateGroups);
		process.prependOnceListener('SIGINT', interrupt);
		process.prependOnceListener('SIGTERM', interrupt);
	}
	activeGroups.add(pid);
	return () => {
		activeGroups.delete(pid);
		signalDevWorkerGroup(pid, 'SIGKILL');
		if (activeGroups.size) return;
		process.off('exit', terminateGroups);
		process.off('SIGINT', interrupt);
		process.off('SIGTERM', interrupt);
	};
}

export function spawnDevWorker(site: string, script: string, ...args: string[]) {
	const child = spawn('bun', [path.join(site, 'tooling', script), ...args], {
		cwd: site,
		detached,
		stdio: ['ignore', 'inherit', 'inherit', 'ipc']
	});
	const releaseGroup = detached && child.pid ? trackGroup(child.pid) : undefined;
	let stopped = false;
	let timeout: ReturnType<typeof setTimeout> | undefined;
	function signal(kind: NodeJS.Signals) {
		if (!signalDevWorkerGroup(child.pid, kind)) child.kill(kind);
	}
	child.once('exit', () => {
		stopped = true;
		clearTimeout(timeout);
		releaseGroup?.();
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
