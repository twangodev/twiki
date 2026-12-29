import * as pagefind from 'pagefind';
import path from 'node:path';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fileSearchRecord } from './lib/file-search.js';
import { noteSearchInput, searchHtmlInputs } from './lib/search-inputs.js';
import {
	restoreSearchCache,
	saveSearchCache,
	searchInputKey,
	selectSearchCache
} from './lib/search-cache.js';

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
	const manifest = JSON.parse(readFileSync('build/generated/content-manifest.json', 'utf8'));
	const html = searchHtmlInputs(manifest, (slug) =>
		readPage(path.join('build/generated/pages', `${slug}.json`))
	);
	const entries = JSON.parse(readFileSync('src/lib/generated/file-entries.json', 'utf8'));
	const records = entries.map(fileSearchRecord);
	const edition = process.env.VITE_PUBLIC_EDITION === 'true' ? 'public' : 'full';
	const pagefindVersion = JSON.parse(
		readFileSync(
			path.resolve(path.dirname(fileURLToPath(import.meta.resolve('pagefind'))), '../package.json'),
			'utf8'
		)
	).version;
	const key = searchInputKey({ html, records, pagefindVersion, edition });
	const cacheRoot = path.resolve('build/generated/cache');
	const cache = path.join(cacheRoot, 'search', edition, key);
	const output = path.join(directory, 'pagefind');
	if (restoreSearchCache(cache, output, key, edition)) {
		const saved = JSON.parse(readFileSync(path.join(cache, 'manifest.json'), 'utf8'));
		selectSearchCache(cacheRoot, edition, [
			`search/${edition}/${key}/manifest.json`,
			...saved.files.map(
				/** @param {{path: string}} file */ (file) => `search/${edition}/${key}/files/${file.path}`
			)
		]);
		console.log(
			`search: ${html.length} pages + ${entries.length} file records in ${((performance.now() - start) / 1000).toFixed(2)}s (complete index cached)`
		);
		return;
	}
	try {
		await writeIndex(output, html, records);
		try {
			selectSearchCache(cacheRoot, edition, saveSearchCache(cacheRoot, output, key, edition));
		} catch {
			selectSearchCache(cacheRoot, edition, []);
			console.log(
				'search: complete index cache could not be saved; generated index remains available'
			);
		}
		console.log(
			`search: ${html.length} pages + ${entries.length} file records in ${((performance.now() - start) / 1000).toFixed(2)}s`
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
 * @param {Iterable<import('pagefind').HTMLFile>} html
 * @param {Iterable<import('pagefind').CustomRecord>} records
 */
async function writeIndex(output, html, records) {
	const { index, errors } = await pagefind.createIndex();
	if (!index) throw new Error(errors.join('\n'));
	await addInBatches(html, (input) => index.addHTMLFile(input));
	await addInBatches(records, (record) => index.addCustomRecord(record));
	// The index owns this directory; remove old generations on a cache miss.
	rmSync(output, { recursive: true, force: true });
	const written = await index.writeFiles({ outputPath: output });
	if (written.errors.length) throw new Error(written.errors.join('\n'));
	await index.deleteIndex();
}

/** @param {string[]} pageFiles */
function* courseSearchInputs(pageFiles) {
	for (const file of pageFiles) {
		const input = noteSearchInput(readPage(file));
		if (input) yield input;
	}
}

/** @param {string} plan */
async function indexCourses(plan) {
	/** @type {import('./lib/course-packaging').CourseSearchPlan[]} */
	const courses = JSON.parse(readFileSync(plan, 'utf8'));
	try {
		for (const { course, output, pageFiles, catalogPaths } of courses) {
			const records = catalogPaths.map((file) => fileSearchRecord({ course, file }));
			await writeIndex(output, courseSearchInputs(pageFiles), records);
		}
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
