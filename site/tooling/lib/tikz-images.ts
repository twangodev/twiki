import type { Data, Element, Root } from 'hast';
import { runConcurrently } from './concurrency';
import {
	checkpointTikz,
	contentHash,
	readTikz,
	tikzCacheFile,
	writeCheckedPayload,
	type ContentEdition
} from './content-cache';
import { maxTikzBatchSize, renderTikzBatch, TikzRenderError } from './tikz';
import { visitElements } from './visit-elements';

type Diagram = NonNullable<Data['tikz']>;
type Picture = { node: Element; key: string; alt: string };

function imageUrl(svg: string) {
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

export function tikzImages(cache: string, renderer: string, edition?: ContentEdition) {
	const images = new Map<string, string>();
	const pictures = new WeakMap<Root, Picture[]>();

	async function prepare(trees: Root[], retained: string[] = []) {
		const started = performance.now();
		const keys = new Map<string, string>();
		const pending = new Map<string, Diagram[]>();
		function lookup(diagram: Diagram) {
			const { source, note } = diagram;
			const known = keys.get(source);
			if (known) return known;
			const key = contentHash(renderer + source);
			keys.set(source, key);
			if (images.has(key)) return key;
			const saved = readTikz(cache, key);
			if (saved) images.set(key, imageUrl(saved));
			else {
				if (!pending.has(note)) pending.set(note, []);
				pending.get(note)!.push(diagram);
			}
			return key;
		}

		async function render(batch: Diagram[], signal: AbortSignal) {
			try {
				await renderTikzBatch(
					batch.map((diagram) => diagram.source),
					(source, svg) => {
						const key = keys.get(source)!;
						writeCheckedPayload(cache, tikzCacheFile(key), { key, svg });
						images.set(key, imageUrl(svg));
					},
					{ signal }
				);
			} catch (error) {
				const diagram = batch[error instanceof TikzRenderError ? error.index : 0];
				throw new Error(`${diagram.location}: tikz: ${(error as Error).message}`, { cause: error });
			}
		}

		for (const tree of trees) {
			const nodes: Picture[] = [];
			visitElements(tree, (node) => {
				const diagram = node.data?.tikz;
				if (diagram) nodes.push({ node, key: lookup(diagram), alt: diagram.alt || 'TikZ diagram' });
			});
			if (nodes.length) pictures.set(tree, nodes);
		}
		if (edition)
			checkpointTikz(cache, edition, new Set([...retained, ...images.keys(), ...keys.values()]));
		if (!keys.size) return;
		const batches: Diagram[][] = [];
		let misses = 0;
		for (const diagrams of pending.values()) {
			misses += diagrams.length;
			for (let i = 0; i < diagrams.length; i += maxTikzBatchSize)
				batches.push(diagrams.slice(i, i + maxTikzBatchSize));
		}
		await runConcurrently(batches, render);
		console.log(
			`tikz: ${keys.size - misses} cached, ${misses} rendered in ${Math.round(performance.now() - started)}ms`
		);
	}

	function embed(tree: Root) {
		const nodes = pictures.get(tree);
		if (!nodes) return;
		const used = new Set<string>();
		for (const { node, key, alt } of nodes) {
			const src = images.get(key);
			if (!src) throw new Error(`Missing rendered TikZ diagram: ${key}`);
			used.add(key);
			node.tagName = 'picture';
			node.children = [
				{
					type: 'element',
					tagName: 'img',
					properties: { alt, className: ['tikz'], src },
					children: []
				}
			];
		}
		return [...used];
	}

	return { prepare, embed };
}
