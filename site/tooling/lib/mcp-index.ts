import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { PageDoc } from '../../src/lib/types';
import { searchTerms, type NoteIndex, type TermIndex } from '../../worker/mcp-search';
import { shardIndex } from '../../worker/shard-index';

const targetMatchesPerShard = 100_000;

export class McpIndexBuilder {
	private readonly slugs: string[] = [];
	private readonly terms = new Map<string, number[]>();
	private matches = 0;

	add(page: PageDoc) {
		if (page.locked || page.markdown === undefined) return;
		const id = this.slugs.push(page.slug) - 1;
		const text = [page.slug, page.title, ...page.tags, page.markdown].join(' ');
		for (const term of searchTerms(text)) {
			const ids = this.terms.get(term);
			if (ids) ids.push(id);
			else this.terms.set(term, [id]);
			this.matches++;
		}
	}

	write(metadata: string) {
		const directory = path.join(metadata, 'mcp');
		mkdirSync(directory);
		const shards = Math.max(1, Math.ceil(this.matches / targetMatchesPerShard));
		const index: NoteIndex = { slugs: this.slugs, shards };
		writeFileSync(path.join(directory, 'index.json'), JSON.stringify(index));
		const files: TermIndex[] = Array.from({ length: shards }, () => Object.create(null));
		for (const [term, ids] of this.terms) files[shardIndex(term, shards)][term] = ids;
		for (const [shard, terms] of files.entries())
			writeFileSync(path.join(directory, shard + '.json'), JSON.stringify(terms));
	}
}
