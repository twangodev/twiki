import { isFileBrowserPath } from '../src/lib/course-paths.js';
import { shardIndex } from './shard-index';

export const currentRoutingLayout = 'file-history';

const partitions = { files: 128, listings: 32, fragments: 32, search: 1, content: 64 };

export function routePathname(pathname: string) {
	if (pathname.endsWith('.html__data.json') && isFileBrowserPath(pathname))
		return pathname.slice(0, -'__data.json'.length);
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

export function routingShard(route: string) {
	const group = routeGroup(route);
	const key = group === 'files' ? fileHistoryKey(route) : route;
	return shardFile(group, shardIndex(key, partitions[group]));
}

export function routingShardFiles() {
	return Object.entries(partitions).flatMap(([group, count]) =>
		Array.from({ length: count }, (_, index) => shardFile(group, index))
	);
}
