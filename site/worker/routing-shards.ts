import { isFileBrowserPath } from './publication';
import { shardIndex } from './shard-index';

export const currentRoutingLayout = 'file-history';
export type RoutingLayout = 'path' | typeof currentRoutingLayout;

const partitions = { files: 128, listings: 32, fragments: 32, search: 1, content: 64 };

export function routePathname(pathname: string) {
	return pathname.endsWith('/__data.json')
		? pathname.slice(0, -'/__data.json'.length) || '/'
		: pathname.replace(/\/$/, '') || '/';
}

function routeGroup(route: string) {
	if (route.startsWith('/_files/')) return 'files';
	if (route.startsWith('/pagefind/fragment/')) return 'fragments';
	if (route.startsWith('/pagefind/')) return 'search';
	if (isFileBrowserPath(route) || route.startsWith('/tags/')) return 'listings';
	return 'content';
}

function shardFile(group: string, index: number) {
	return `routing/${group}-${index}.json`;
}

function fileHistoryKey(route: string) {
	return /^\/_files\/history\/[a-f0-9]{64}(?=[.-])/.exec(route)?.[0] ?? route;
}

export function routingShard(route: string, layout: RoutingLayout = currentRoutingLayout) {
	const group = routeGroup(route);
	const key = group === 'files' && layout === 'file-history' ? fileHistoryKey(route) : route;
	return shardFile(group, shardIndex(key, partitions[group]));
}

export function routingShardFiles() {
	return Object.entries(partitions).flatMap(([group, count]) =>
		Array.from({ length: count }, (_, index) => shardFile(group, index))
	);
}
