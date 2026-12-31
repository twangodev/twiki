import type { ContentRouting } from '../../worker/content-runtime';
import { routePathname, routingShard, routingShardFiles } from '../../worker/routing-shards';

const minimumShardedEntries = 4096;

function emptyShard(): ContentRouting {
	return { schemaVersion: 1, routes: [], assets: Object.create(null) };
}

export function partitionRouting(routing: ContentRouting) {
	if (routing.routes.length + Object.keys(routing.assets).length < minimumShardedEntries)
		return { sharded: false, files: new Map([['routing.json', routing]]) };
	const files = new Map(routingShardFiles().map((name) => [name, emptyShard()]));
	for (const route of routing.routes) {
		const shard = files.get(routingShard(route))!;
		shard.routes.push(route);
		const key = routing.htmlKeys?.[route];
		if (key) (shard.htmlKeys ??= Object.create(null))[route] = key;
	}
	for (const [pathname, target] of Object.entries(routing.assets)) {
		const shard = files.get(routingShard(routePathname(pathname)))!;
		shard.assets[pathname] = target;
	}
	return { sharded: true, files };
}
