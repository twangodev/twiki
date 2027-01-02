import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { createRequire, isBuiltin } from 'node:module';
import path from 'node:path';
import { rolldown } from 'rolldown';
import { isolatedNodeEnvironment, nodeRuntimeVersion } from './lib/node-runtime';

const site = path.resolve(import.meta.dirname, '..');
const socialAssets = ['assets/fonts/OverusedGrotesk-SemiBold.ttf', 'assets/social-background.svg'];
const rAssets = ['tooling/lib/knit-rmd.R'];
const tikzWorker = 'tooling/lib/tikz-worker.js';
const socialWorker = 'tooling/lib/social-image-worker.ts';

// Runtime reads and subprocess entrypoints are not visible in the import graph.
export const stages = {
	parser: { entries: ['tooling/compiler.ts'], assets: [] },
	history: { entries: ['tooling/lib/file-history.ts'], assets: [] },
	gitdates: { entries: ['tooling/lib/lastmod.ts'], assets: [] },
	social: { entries: [socialWorker], assets: socialAssets },
	tikz: { entries: ['tooling/lib/tikz.ts', tikzWorker], assets: [] },
	text: { entries: ['tooling/lib/text-exports.ts'], assets: [] },
	rmd: { entries: ['tooling/lib/rmd-previews.ts'], assets: rAssets },
	files: {
		entries: ['tooling/lib/course-files.ts', 'tooling/lib/history-worker.ts'],
		assets: rAssets
	},
	pipeline: {
		entries: [
			'tooling/pipeline.ts',
			tikzWorker,
			socialWorker,
			'tooling/lib/history-worker.ts',
			'tooling/dev-content-worker.ts',
			'tooling/dev-input-worker.ts',
			'tooling/dev-rmd-worker.ts'
		],
		assets: [...socialAssets, ...rAssets]
	}
};

export type Stage = keyof typeof stages;

function tikzRuntime(root: string, required: boolean) {
	const hash = createHash('sha256').update(nodeRuntimeVersion(isolatedNodeEnvironment()));
	let entry: string;
	try {
		entry = createRequire(realpathSync(path.join(root, tikzWorker))).resolve('node-tikzjax');
	} catch (error) {
		if (required || (error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
		return hash.update('missing').digest('hex');
	}
	for (const directory of ['tex', 'css/bakoma/ttf']) {
		const folder = path.resolve(path.dirname(entry), '..', directory);
		for (const name of readdirSync(folder).sort())
			hash.update(name).update(readFileSync(path.join(folder, name)));
	}
	return hash.digest('hex');
}

function stageInput(root: string, file: string, stage: Stage) {
	const bytes = readFileSync(path.join(root, file));
	if (file !== 'src/lib/site-config.json' || (stage !== 'parser' && stage !== 'text')) return bytes;
	const { navigation: _navigation, ...metadata } = JSON.parse(bytes.toString());
	return Buffer.from(JSON.stringify(metadata));
}

/** Hash portable names and bytes; never inode, mtime, or absolute checkout paths. */
function hashFiles(root: string, stage: Stage, files: string[], runtime: string) {
	const hash = createHash('sha256').update(
		JSON.stringify([
			'compiler-stage-v1',
			stage,
			process.version,
			process.versions.bun ?? '',
			process.platform,
			process.arch,
			stages[stage]
		])
	);
	hash.update(runtime);
	for (const file of files) {
		const bytes = stageInput(root, file, stage);
		hash.update(JSON.stringify([file, bytes.length])).update(bytes);
	}
	return hash.digest('hex');
}

export async function stageFingerprint(stage: Stage, root = site): Promise<string> {
	const definition = stages[stage];
	const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
	const packages = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
	const build = await rolldown({
		cwd: root,
		input: definition.entries.map((file) => path.join(root, file)),
		platform: 'node',
		// Tooling uses relative imports and must scan before SvelteKit generates its config.
		tsconfig: false,
		treeshake: false,
		external: (id) =>
			isBuiltin(id) || packages.some((pkg) => id === pkg || id.startsWith(pkg + '/')),
		onwarn(warning) {
			throw new Error(`Cache dependency scan: ${warning.message}`);
		}
	});
	let sources: string[];
	try {
		// Generate in memory so Rolldown traverses imports; never execute or emit the bundle.
		await build.generate({ format: 'esm' });
		sources = (await build.watchFiles).map((file) =>
			path.relative(root, file).split(path.sep).join('/')
		);
	} finally {
		await build.close();
	}
	const files = [
		...new Set([...sources, ...definition.assets, 'bun.lock', 'package.json', 'tsconfig.json'])
	].sort();
	const runtime = stage === 'tikz' ? tikzRuntime(root, packages.includes('node-tikzjax')) : '';
	return hashFiles(root, stage, files, runtime);
}
