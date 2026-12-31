import { readFileSync } from 'node:fs';
import type { ContentDescriptor, ContentRouting } from '../../worker/content-runtime';
import { routingShardFiles } from '../../worker/routing-shards';

/** Read the active deployment inventory, never legacy outputs left by static builds. */
export function runtimeSnapshot(edition: 'public' | 'full' = 'public') {
	const descriptor: ContentDescriptor = JSON.parse(
		readFileSync('build/.svelte-kit/cloudflare/_content/current.json', 'utf8')
	);
	const directory = `build/.svelte-kit/cloudflare/_content/${edition}/${descriptor.snapshots[edition]}`;
	const files = descriptor.shardedRouting?.includes(edition)
		? routingShardFiles()
		: ['routing.json'];
	const routing: ContentRouting = { schemaVersion: 1, routes: [], assets: {} };
	for (const file of files) {
		const part: ContentRouting = JSON.parse(readFileSync(`${directory}/${file}`, 'utf8'));
		routing.routes.push(...part.routes);
		Object.assign(routing.assets, part.assets);
	}
	routing.routes.sort();
	return { descriptor, directory, routing };
}
