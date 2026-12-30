import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const maxStagedUrlLength = 240;
const maxDirectoryDepth = 16;

/** @param {string | undefined} url */
function directoryRoute(url) {
	if (!url || url.length > maxStagedUrlLength || !/^(?:\/[a-z0-9_-]+)+$/.test(url)) return;
	const route = url.slice(1).split('/');
	if (route.length <= maxDirectoryDepth) return route;
}

/**
 * @param {import('pagefind').PagefindIndex} index
 * @param {import('pagefind').HTMLFile[]} pages
 * @param {string} output
 */
export async function indexDirectoryRoutes(index, pages, output) {
	const parent = path.dirname(output);
	mkdirSync(parent, { recursive: true });
	const temporary = mkdtempSync(path.join(parent, '.search-input-'));
	const explicit = [];
	/** @type {Map<number, number>} */
	const depths = new Map();
	try {
		for (const page of pages) {
			const route = directoryRoute(page.url);
			if (!route) {
				explicit.push(page);
				continue;
			}
			const depth = route.length;
			const file = path.join(temporary, String(depth), ...route);
			mkdirSync(path.dirname(file), { recursive: true });
			writeFileSync(file, page.content, { flag: 'wx' });
			depths.set(depth, (depths.get(depth) ?? 0) + 1);
		}
		for (const [depth, count] of depths) {
			const result = await index.addDirectory({
				path: path.join(temporary, String(depth)),
				glob: Array(depth).fill('*').join('/')
			});
			if (result.errors.length) throw new Error(result.errors.join('\n'));
			if (result.page_count !== count)
				throw new Error(`Pagefind read ${result.page_count} of ${count} staged pages`);
		}
		return explicit;
	} finally {
		rmSync(temporary, { recursive: true, force: true });
	}
}
