import { spawnSync } from 'node:child_process';

export function nodeRuntimeVersion(searchPath = process.env.PATH, cwd?: string) {
	if (!searchPath) return 'missing';
	const node = spawnSync('node', ['--version'], {
		cwd,
		env: { PATH: searchPath },
		encoding: 'utf8',
		timeout: 5000
	});
	return node.status === 0 ? node.stdout.trim() || 'missing' : 'missing';
}
