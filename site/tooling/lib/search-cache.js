import { createHash } from 'node:crypto';
import {
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import path from 'node:path';

/** @param {string | Uint8Array} bytes */
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The exact HTML/custom records, their submission order and Pagefind version
 * identify the complete index. Neither checkout paths nor filesystem timestamps
 * participate. Edition is explicit even when two tiny fixtures happen to match.
 * Hash each submission separately so the entire index never has to fit in one string.
 * @param {{html: Iterable<import('pagefind').HTMLFile>; records: Iterable<import('pagefind').CustomRecord>; pagefindVersion: string; edition: string; course?: string}} input
 */
export function searchInputKey({ html, records, pagefindVersion, edition, course }) {
	const hash = createHash('sha256');
	hash.update(JSON.stringify(['pagefind-inputs-v2', edition, pagefindVersion]));
	if (course !== undefined) hash.update(JSON.stringify(['course', course]));
	for (const page of html) hash.update(JSON.stringify(['html', page]));
	for (const record of records) hash.update(JSON.stringify(['record', record]));
	return hash.digest('hex');
}

/** @param {string} file */
function safePath(file) {
	return (
		file.length < 1024 &&
		/^[\w.-]+(?:\/[\w.-]+)*$/.test(file) &&
		file.split('/').every((segment) => segment !== '.' && segment !== '..')
	);
}

/** @param {string} directory */
function ownedDirectory(directory) {
	const absolute = path.resolve(directory);
	let current = path.parse(absolute).root;
	for (const part of absolute.slice(current.length).split(path.sep)) {
		current = path.join(current, part);
		const info = lstatSync(current, { throwIfNoEntry: false });
		if (!info) break;
		if (!info.isDirectory()) throw new Error('Redirected search directory');
	}
	return absolute;
}

/** @param {string} root */
function filesIn(root) {
	/** @type {string[]} */
	const files = [];
	/** @param {string} directory */
	function visit(directory) {
		for (const entry of readdirSync(path.join(root, directory), { withFileTypes: true })) {
			const relative = directory ? `${directory}/${entry.name}` : entry.name;
			if (!safePath(relative)) throw new Error('Invalid Pagefind output path');
			if (entry.isDirectory()) visit(relative);
			else if (entry.isFile()) files.push(relative);
			else throw new Error('Pagefind output must contain regular files');
		}
	}
	visit('');
	return files.sort();
}

/** @param {string} cache @param {string} key @param {string} edition */
function readSearchCache(cache, key, edition) {
	try {
		const root = ownedDirectory(cache);
		const manifestPath = path.join(root, 'manifest.json');
		if (!lstatSync(manifestPath).isFile()) return false;
		const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
		if (
			manifest.version !== 1 ||
			manifest.key !== key ||
			manifest.edition !== edition ||
			!Array.isArray(manifest.files) ||
			manifest.filesSha256 !== digest(JSON.stringify(manifest.files)) ||
			!manifest.files.length ||
			manifest.files.length > 100000
		)
			return false;
		/** @type {Map<string, Buffer>} */
		const verified = new Map();
		const directories = new Set();
		let total = 0;
		for (const file of manifest.files) {
			if (
				typeof file.path !== 'string' ||
				!safePath(file.path) ||
				verified.has(file.path) ||
				!Number.isSafeInteger(file.bytes) ||
				file.bytes < 0 ||
				!/^[a-f0-9]{64}$/.test(file.sha256)
			)
				return false;
			total += file.bytes;
			if (total > 512 * 1024 * 1024) return false;
			const source = path.join(root, 'files', file.path);
			const directory = path.dirname(source);
			if (!directories.has(directory)) directories.add(ownedDirectory(directory));
			const stat = lstatSync(source);
			if (!stat.isFile() || stat.size !== file.bytes) return false;
			const bytes = readFileSync(source);
			if (digest(bytes) !== file.sha256) return false;
			verified.set(file.path, bytes);
		}
		if (!verified.has('pagefind.js') || !verified.has('pagefind-entry.json')) return false;
		return verified;
	} catch {
		return false;
	}
}

/** @param {string} edition @param {string} key @param {Iterable<string>} files */
function generationFiles(edition, key, files) {
	const relative = `search/${edition}/${key}`;
	return [`${relative}/manifest.json`, ...Array.from(files, (file) => `${relative}/files/${file}`)];
}

/** @param {string} cacheRoot @param {unknown} keys */
export function courseSearchCacheFiles(cacheRoot, keys) {
	if (!Array.isArray(keys)) return;
	return keys.flatMap((key) => {
		if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key))
			throw new Error('Invalid course search cache key');
		const files = readSearchCache(path.join(cacheRoot, 'search/courses', key), key, 'courses');
		return files ? generationFiles('courses', key, files.keys()) : [];
	});
}

/** Copy a fully validated generation into a clean directory. Validate before
 * replacing any output so a corrupt/missing cache cannot leave a partial index.
 * @param {string | undefined} cache @param {string} output @param {string} key @param {string} edition
 * @param {string[]} [selected]
 */
export function restoreSearchCache(cache, output, key, edition, selected) {
	output = ownedDirectory(output);
	if (!cache) return false;
	const verified = readSearchCache(cache, key, edition);
	if (!verified) return false;
	/** @type {string | undefined} */
	let temporary;
	try {
		mkdirSync(path.dirname(output), { recursive: true });
		temporary = mkdtempSync(`${output}.tmp-`);
		for (const [file, bytes] of verified) {
			mkdirSync(path.dirname(path.join(temporary, file)), { recursive: true });
			writeFileSync(path.join(temporary, file), bytes);
		}
		rmSync(output, { recursive: true, force: true });
		renameSync(temporary, output);
		temporary = undefined;
		if (selected) selected.push(...generationFiles(edition, key, verified.keys()));
		return true;
	} catch {
		return false;
	} finally {
		if (temporary) rmSync(temporary, { recursive: true, force: true });
	}
}

/** Publish a successful complete index, then its manifest. Returns portable
 * filenames for encrypted cache transport, including the validating manifest.
 * @param {string} cacheRoot @param {string} output @param {string} key @param {string} edition
 */
export function saveSearchCache(cacheRoot, output, key, edition) {
	if (!/^[\w-]+$/.test(edition) || !/^[a-f0-9]{64}$/.test(key))
		throw new Error('Invalid search cache path');
	output = ownedDirectory(output);
	const files = filesIn(output);
	if (!files.includes('pagefind.js') || !files.includes('pagefind-entry.json'))
		throw new Error('Incomplete Pagefind output');
	const cache = ownedDirectory(path.join(cacheRoot, 'search', edition, key));
	mkdirSync(path.dirname(cache), { recursive: true });
	const temporary = mkdtempSync(`${cache}.tmp-`);
	try {
		const manifest = {
			version: 1,
			key,
			edition,
			files: files.map((file) => {
				const bytes = readFileSync(path.join(output, file));
				mkdirSync(path.dirname(path.join(temporary, 'files', file)), { recursive: true });
				writeFileSync(path.join(temporary, 'files', file), bytes);
				return { path: file, bytes: bytes.length, sha256: digest(bytes) };
			})
		};
		writeFileSync(
			path.join(temporary, 'manifest.json'),
			JSON.stringify({ ...manifest, filesSha256: digest(JSON.stringify(manifest.files)) })
		);
		rmSync(cache, { recursive: true, force: true });
		renameSync(temporary, cache);
		return generationFiles(edition, key, files);
	} finally {
		rmSync(temporary, { recursive: true, force: true });
	}
}

/** @param {string} cacheRoot @param {string} edition @param {string[]} files */
export function selectSearchCache(cacheRoot, edition, files) {
	if (!/^[\w-]+$/.test(edition)) return;
	const selection = JSON.stringify(files);
	try {
		const root = ownedDirectory(cacheRoot);
		mkdirSync(root, { recursive: true });
		const target = path.join(root, `search-current-${edition}.json`);
		const existing = lstatSync(target, { throwIfNoEntry: false });
		if (existing && !existing.isFile()) return;
		/** @type {string | undefined} */
		let temporary;
		try {
			temporary = mkdtempSync(`${target}.tmp-`);
			const file = path.join(temporary, 'current.json');
			writeFileSync(file, selection, { flag: 'wx' });
			renameSync(file, target);
		} catch {
			if (existing) rmSync(target, { force: true });
		} finally {
			if (temporary) rmSync(temporary, { recursive: true, force: true });
		}
	} catch {
		return;
	}
}
