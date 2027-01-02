import { spawnSync } from 'node:child_process';

export function isolatedNodeEnvironment() {
	return { PATH: process.env.PATH };
}

export function nodeRuntimeVersion(env: NodeJS.ProcessEnv, cwd?: string) {
	if (!env.PATH) return 'missing';
	const node = spawnSync('node', ['--version'], {
		cwd,
		env,
		encoding: 'utf8',
		timeout: 5000
	});
	return node.status === 0 ? node.stdout.trim() || 'missing' : 'missing';
}
