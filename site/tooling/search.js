import * as pagefind from 'pagefind';
import path from 'node:path';
import { lstatSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isCourseSegment } from '../src/lib/course-paths.js';
import { fileSearchRecord } from './lib/file-search.js';
import { noteSearchInput, orderedSearchPages, searchHtmlInputs } from './lib/search-inputs.js';
import { indexDirectoryRoutes } from './lib/pagefind-directory.js';
import {
	restoreSearchCache,
	saveSearchCache,
	searchInputKey,
	selectSearchCache
} from './lib/search-cache.js';

const cacheRoot = 'build/generated/cache';
const pagefindVersion = JSON.parse(
	readFileSync(new URL('../package.json', import.meta.resolve('pagefind')), 'utf8')
).version;

/**
 * @param {string} file
 * @returns {import('../src/lib/types').PageDoc}
 */
function readPage(file) {
	return JSON.parse(readFileSync(file, 'utf8'));
}

/** @param {string} directory */
export async function indexSearch(directory) {
	const start = performance.now();
	selectSearchCache(cacheRoot, 'courses', []);
	const manifest = JSON.parse(readFileSync('build/generated/content-manifest.json', 'utf8'));
	const html = searchHtmlInputs(manifest, (slug) =>
		readPage(path.join('build/generated/pages', `${slug}.json`))
	);
	const entries = JSON.parse(readFileSync('src/lib/generated/file-entries.json', 'utf8'));
	const records = entries.map(fileSearchRecord);
	const edition = process.env.VITE_PUBLIC_EDITION === 'true' ? 'public' : 'full';
	const output = path.join(directory, 'pagefind');
	try {
		const { cached, files } = await indexWithCache(output, html, records, edition);
		selectSearchCache(cacheRoot, edition, files);
		console.log(
			`search: ${html.length} pages + ${entries.length} file records in ${((performance.now() - start) / 1000).toFixed(2)}s${cached ? ' (complete index cached)' : ''}`
		);
	} finally {
		await pagefind.close();
	}
}

/**
 * @template T
 * @param {Iterable<T>} inputs
 * @param {(input: T) => Promise<import('pagefind').NewFileResponse>} submit
 */
async function addInBatches(inputs, submit) {
	/** @type {T[]} */
	const batch = [];
	async function flush() {
		const results = await Promise.all(batch.map(submit));
		for (const { errors } of results) if (errors.length) throw new Error(errors.join('\n'));
		batch.length = 0;
	}
	for (const input of inputs) {
		batch.push(input);
		if (batch.length === 64) await flush();
	}
	if (batch.length) await flush();
}

/** @param {string} output
 * @param {import('pagefind').HTMLFile[]} html
 * @param {import('pagefind').CustomRecord[]} records
 * @param {string} edition
 * @param {string} [course]
 */
async function indexWithCache(output, html, records, edition, course) {
	const customBinary =
		process.env.PAGEFIND_EXTENDED_BINARY_PATH || process.env.PAGEFIND_BINARY_PATH;
	const parallel =
		edition === 'full' && course === undefined && !customBinary && process.platform !== 'win32';
	if (parallel) html = orderedSearchPages(html);
	const key = searchInputKey({ html, records, pagefindVersion, edition, course });
	const scope = course === undefined ? edition : 'courses';
	const cache = customBinary ? undefined : path.join(cacheRoot, 'search', scope, key);
	/** @type {string[]} */
	const files = [];
	if (restoreSearchCache(cache, output, key, scope, course === undefined ? files : undefined))
		return { cached: true, key, files };

	const { index, errors } = await pagefind.createIndex();
	if (!index) throw new Error(errors.join('\n'));
	const explicit = parallel ? await indexDirectoryRoutes(index, html, output) : html;
	await addInBatches(explicit, (input) => index.addHTMLFile(input));
	await addInBatches(records, (record) => index.addCustomRecord(record));
	// The index owns this directory; remove old generations on a cache miss.
	rmSync(output, { recursive: true, force: true });
	const written = await index.writeFiles({ outputPath: output });
	if (written.errors.length) throw new Error(written.errors.join('\n'));
	await index.deleteIndex();
	if (!cache) return { cached: false, files };
	try {
		return { cached: false, key, files: saveSearchCache(cacheRoot, output, key, scope) };
	} catch {
		console.log(
			'search: complete index cache could not be saved; generated index remains available'
		);
		return { cached: false, files: [] };
	}
}

/** @param {import('./lib/course-packaging').CourseSearchPlan} plan */
function courseSearchInputs({ course, output, pageFiles }) {
	const metadata = path.resolve(output, '../../..');
	const scoped = path.join(metadata, 'courses', course);
	if (
		!isCourseSegment(course) ||
		!metadata.startsWith(path.resolve('build') + path.sep) ||
		output !== path.join(scoped, 'pagefind')
	)
		throw new Error('Invalid course search scope');
	const roots = [metadata, scoped].map((root) => path.join(root, 'pages') + path.sep);
	return pageFiles.map((file) => {
		const root = roots.find((root) => file.startsWith(root + course + path.sep));
		if (!root || !lstatSync(file).isFile() || realpathSync.native(file) !== file)
			throw new Error(`Invalid course search file: ${file}`);
		const page = readPage(file);
		const input = noteSearchInput(page);
		if (
			!input ||
			page.publication?.public !== false ||
			!page.slug.startsWith(course + '/') ||
			/[\\%?#]/.test(page.slug) ||
			page.slug.split('/').some((part) => part === '.' || part === '..') ||
			file !== path.join(root, `${page.slug}.json`)
		)
			throw new Error(`Invalid course search page: ${file}`);
		return input;
	});
}

/** @param {string} plan */
async function indexCourses(plan) {
	selectSearchCache(cacheRoot, 'courses', []);
	/** @type {import('./lib/course-packaging').CourseSearchPlan[]} */
	const courses = JSON.parse(readFileSync(plan, 'utf8'));
	const keys = [];
	let cached = 0;
	try {
		for (const entry of courses) {
			const { course, output, catalogPaths } = entry;
			const html = courseSearchInputs(entry);
			const records = catalogPaths.map((file) => fileSearchRecord({ course, file }));
			const result = await indexWithCache(output, html, records, 'full', course);
			if (result.key) keys.push(result.key);
			if (result.cached) cached++;
		}
		selectSearchCache(cacheRoot, 'courses', keys);
		console.log(`search: ${cached}/${courses.length} course indexes cached`);
	} finally {
		await pagefind.close();
	}
}

// The build orchestrator runs this in the same Node runtime as Vite's adapter.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	if (!process.argv[2]) throw new Error('Expected Pagefind output directory');
	if (process.argv[2] === '--courses') await indexCourses(process.argv[3]);
	else await indexSearch(process.argv[2]);
}
