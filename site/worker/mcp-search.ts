import type { AssetBinding } from './content-runtime';

export interface NoteIndex {
	slugs: string[];
	shards: number;
}

export type TermIndex = Record<string, number[]>;
const maxQueryTerms = 12;
const maxResults = 20;

export function searchTerms(text: string) {
	const terms = new Set<string>();
	for (const [term] of text
		.normalize('NFKC')
		.toLowerCase()
		.matchAll(/[\p{L}\p{M}]+|\p{N}+/gu))
		if (term.length <= 80) terms.add(term);
	return terms;
}

export function termShard(word: string, shards: number) {
	let hash = 0;
	for (let i = 0; i < word.length; i++) hash = (Math.imul(hash, 31) + word.charCodeAt(i)) >>> 0;
	return hash % shards;
}

function queryByShard(query: string, shards: number) {
	const groups = new Map<number, string[]>();
	for (const term of [...searchTerms(query)].slice(0, maxQueryTerms)) {
		const shard = termShard(term, shards);
		const group = groups.get(shard) ?? [];
		group.push(term);
		groups.set(shard, group);
	}
	return groups;
}

export async function searchNotes<Note extends { id: string; title: string }>(
	assets: AssetBinding,
	snapshot: string,
	query: string,
	visible: ReadonlyMap<string, Note>
) {
	async function readIndex<T>(name: string | number) {
		const url = `https://wisconsin-content.internal/_content/full/${snapshot}/mcp/${name}.json`;
		const response = await assets.fetch(new Request(url));
		if (response.status !== 200) throw new Error('Note search unavailable');
		return (await response.json()) as T;
	}

	const { slugs, shards } = await readIndex<NoteIndex>('index');
	const scores = new Map<Note, number>();
	for (const [shard, terms] of queryByShard(query, shards)) {
		const index = await readIndex<TermIndex>(shard);
		for (const term of terms) {
			if (!Object.hasOwn(index, term)) continue;
			const matches = index[term]
				.map((id) => visible.get(slugs[id]))
				.filter((note) => note !== undefined);
			if (!matches.length) continue;
			const weight = Math.log1p(visible.size / matches.length);
			for (const note of matches) {
				const inTitle = searchTerms(note.title).has(term);
				scores.set(note, (scores.get(note) ?? 0) + weight * (inTitle ? 2 : 1));
			}
		}
	}
	return [...scores]
		.sort(([a, scoreA], [b, scoreB]) => scoreB - scoreA || a.id.localeCompare(b.id))
		.slice(0, maxResults)
		.map(([note]) => note);
}
