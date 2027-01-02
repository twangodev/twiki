import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';

const packaged = [
	'.gitignore',
	'favicon.ico',
	'fonts/JetBrainsMono-Italic-VF.woff2',
	'fonts/JetBrainsMono-VF.woff2',
	'fonts/OverusedGrotesk-LICENSE.txt',
	'fonts/OverusedGrotesk-VF.woff2',
	'fonts/OverusedGrotesk-v0.4-VF.woff2',
	'fonts/Virgil.woff2'
];

/** @param {string} site */
function trackedStaticFiles(site) {
	if (existsSync(path.join(site, '../engine.json'))) return [];
	try {
		return execFileSync('git', ['-C', site, 'ls-files', '--cached', '-z', '--', 'static'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		})
			.split('\0')
			.filter((file) => file.startsWith('static/'))
			.map((file) => file.slice('static/'.length));
	} catch {
		return [];
	}
}

/** @param {string} site */
export function maintainedStaticFiles(site) {
	const root = path.join(realpathSync(site), 'static');
	/** @type {Map<string, string>} */
	const files = new Map();
	for (const name of new Set([...packaged, ...trackedStaticFiles(site)])) {
		const source = path.join(root, name);
		const info = lstatSync(source, { throwIfNoEntry: false });
		if (!info) continue;
		if (!info.isFile() || realpathSync(source) !== source || !source.startsWith(root + path.sep))
			throw new Error('Maintained static asset must be an owned regular file');
		files.set(name, source);
	}
	return files;
}
