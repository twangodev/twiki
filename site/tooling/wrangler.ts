import { spawn } from 'node:child_process';
import path from 'node:path';
import { prepareWranglerPaths } from './wrangler-paths.js';
import { previewEntryPoint } from './lib/deployment-prepare';

const site = path.resolve(import.meta.dirname, '..');
const directory = prepareWranglerPaths(site);
const args = process.argv.slice(2);
if (args[0] === 'dev') {
	try {
		args.splice(1, 0, await previewEntryPoint(site), '--no-bundle');
	} catch (cause) {
		throw new Error(
			'Rebuild with twiki build --target cloudflare before previewing this project.',
			{ cause }
		);
	}
}
const child = spawn('bunx', ['wrangler', ...args], {
	cwd: site,
	stdio: 'inherit',
	env: { ...process.env, WRANGLER_CACHE_DIR: path.join(directory, 'cache') }
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => child.kill(signal));
child.on('error', (error) => {
	console.error(error);
	process.exitCode = 1;
});
child.on('exit', (code) => {
	process.exitCode = code ?? 1;
});
