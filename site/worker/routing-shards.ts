import { isFileBrowserPath } from './publication';
import { shardIndex } from './shard-index';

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

export function routingShard(route: string) {
	const group = routeGroup(route);
	return shardFile(group, shardIndex(route, partitions[group]));
}

export function routingShardFiles() {
	return Object.entries(partitions).flatMap(([group, count]) =>
		Array.from({ length: count }, (_, index) => shardFile(group, index))
	);
}
