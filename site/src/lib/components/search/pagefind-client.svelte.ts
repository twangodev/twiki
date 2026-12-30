import { cleanResultUrl } from './pagefind-url';
import { pagefindOrder, pagefindTiebreaker } from '$lib/pagefind-order.js';
import { page } from '$app/state';

/**
 * Lazy Pagefind client (cca's `search-client.svelte.ts` rewired from
 * minisearch to Pagefind's chunked static index).
 *
 * The index is produced AFTER `vite build` by the deployment adapter
 * (`pagefind --site build/.svelte-kit/cloudflare`), which drops a self-contained
 * `/pagefind/` bundle into the deployed static assets. We lazy-import its JS
 * API on first palette open, so search costs nothing until used. The Vite dev
 * server never has that bundle — `status: 'missing'` drives the dev fallback
 * message in the palette.
 */

/* Minimal typings for the Pagefind browser API (no published types). */
interface PagefindSubResult {
	title: string;
	url: string;
	excerpt: string;
}

interface PagefindFragment {
	url: string;
	excerpt: string;
	meta: Record<string, string>;
	sub_results: PagefindSubResult[];
}

interface PagefindRawResult {
	id: string;
	score: number;
	data(): Promise<PagefindFragment>;
}

interface PagefindModule {
	init(): Promise<void>;
	destroy(): Promise<void>;
	mergeIndex(path: string, options?: Record<string, unknown>): Promise<void>;
	options(opts: Record<string, unknown>): Promise<void>;
	filters(): Promise<Record<string, Record<string, number>>>;
	search(
		query: string | null,
		options?: { filters?: Record<string, string[]>; sort?: Record<string, 'asc' | 'desc'> }
	): Promise<{ results: PagefindRawResult[] }>;
	debouncedSearch(
		query: string,
		options?: { filters?: Record<string, string[]> },
		debounceMs?: number
	): Promise<{ results: PagefindRawResult[] } | null>;
}

/** One section-level hit (deep link) within a page. */
export interface SearchSection {
	title: string;
	url: string;
	/** Pagefind-generated excerpt HTML (`<mark>` around matched terms). */
	excerpt: string;
}

/** Search hits grouped by page and section. */
export interface SearchGroup {
	id: string;
	title: string;
	url: string;
	sections: SearchSection[];
}

export const searchClient = $state<{
	status: 'idle' | 'loading' | 'ready' | 'missing';
	/** filter name -> value -> result count, from the built index. */
	filters: Record<string, Record<string, number>>;
}>({ status: 'idle', filters: {} });

let pagefind:
	{ index: PagefindModule; breakTies?: ReturnType<typeof pagefindTiebreaker> } | undefined;
let currentKey: string | undefined;
let loading: Promise<void> | undefined;

function searchKey() {
	return JSON.stringify([page.data.edition, page.data.contentVersion, page.data.scopeKey]);
}

export async function ensureIndex(): Promise<void> {
	const key = searchKey();
	if (loading) {
		await loading;
		if (currentKey !== key && searchKey() === key) return ensureIndex();
		return;
	}
	if (currentKey === key && searchClient.status === 'ready') return;
	const indexes: string[] = page.data.searchIndexes ?? [];
	const full = page.data.edition === 'full';
	const previous = pagefind;
	pagefind = undefined;
	currentKey = key;
	searchClient.status = 'loading';
	searchClient.filters = {};
	loading = (async () => {
		try {
			if (previous) await previous.index.destroy();
			// Pagefind assets are selected by the Worker using the current session.
			const bundleUrl = '/pagefind/pagefind.js?' + new URLSearchParams({ version: key });
			const index = (await import(/* @vite-ignore */ bundleUrl)) as PagefindModule;
			await index.init();
			for (const path of indexes) await index.mergeIndex(path, { baseUrl: '/' });
			searchClient.filters = await index.filters();
			const breakTies = full
				? pagefindTiebreaker(() => index.search(null, { sort: { [pagefindOrder]: 'asc' } }))
				: undefined;
			pagefind = { index, breakTies };
			searchClient.status = 'ready';
		} catch {
			searchClient.status = 'missing';
		}
	})();
	try {
		await loading;
	} finally {
		loading = undefined;
	}
}

/** Allow the palette's Retry button to re-attempt a failed load. */
export function resetIndex(): void {
	if (searchClient.status === 'missing') searchClient.status = 'idle';
}

const PAGE_LIMIT = 10;
const SECTIONS_PER_PAGE = 4;

/**
 * Run a debounced Pagefind query. Returns `null` when this call was
 * superseded by a newer keystroke (Pagefind's debouncedSearch contract) —
 * callers must keep previous results in that case.
 */
export async function searchPagefind(
	query: string | null,
	filters: Record<string, string[]>
): Promise<SearchGroup[] | null> {
	const selected = pagefind;
	const isCurrent = () => pagefind === selected && currentKey === searchKey();
	if (!selected || !isCurrent()) return [];
	const opts = Object.keys(filters).length > 0 ? { filters } : undefined;
	const res =
		query === null
			? await selected.index.search(null, opts)
			: await selected.index.debouncedSearch(query, opts, 120);
	if (res === null || !isCurrent()) return null;

	if (selected.breakTies) {
		await selected.breakTies(res.results, PAGE_LIMIT);
		if (!isCurrent()) return null;
	}
	const top = res.results.slice(0, page.data.edition === 'scoped' ? PAGE_LIMIT * 2 : PAGE_LIMIT);
	const fragments = await Promise.all(top.map((r) => r.data()));
	if (!isCurrent()) return null;
	const seen = new Set<string>();
	const groups: SearchGroup[] = [];
	for (const [i, frag] of fragments.entries()) {
		const url = cleanResultUrl(frag.url);
		if (seen.has(url)) continue;
		seen.add(url);
		const title = frag.meta?.title || url;
		let sections: SearchSection[] = (frag.sub_results ?? [])
			.slice(0, SECTIONS_PER_PAGE)
			.map((sub) => ({
				title: sub.title || title,
				url: cleanResultUrl(sub.url),
				excerpt: sub.excerpt
			}));
		if (sections.length === 0) sections = [{ title, url, excerpt: frag.excerpt }];
		groups.push({ id: top[i].id, title, url, sections });
		if (groups.length >= PAGE_LIMIT) break;
	}
	return groups;
}
