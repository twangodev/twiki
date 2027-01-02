import { currentRoutingLayout, routePathname, routingShard } from './routing-shards';
import type { ScopedContent } from './course-packages';

export interface AssetBinding {
	fetch(request: Request): Promise<Response>;
}

export interface ContentContext {
	edition: 'public' | 'full';
	snapshot: string;
	applicationVersion: string;
	scope?: ScopedContent;
	shardedRouting?: boolean;
	manifestHtmlKey?: string;
}

type EditionDigests = Record<ContentContext['edition'], string>;

export interface ContentDescriptor {
	schemaVersion: 1;
	applicationVersion: string;
	snapshots: EditionDigests;
	manifestHtmlKeys?: EditionDigests;
	coursePackages?: true | 'per-course';
	shardedRouting?: ContentContext['edition'][];
	routingLayout?: typeof currentRoutingLayout;
	publicHome?: { link: string | null };
}

export function publicHomeAssetPath(snapshot: string, applicationVersion: string) {
	return `/_content/public/${snapshot}/home-${applicationVersion}`;
}

export interface ContentRouting {
	schemaVersion: 1;
	routes: string[];
	assets: Record<string, string>;
	htmlKeys?: Record<string, string>;
}

export const manifestDependency = 'manifest';

function isDigest(value: unknown): value is string {
	return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function isEditionDigests(value: unknown): value is EditionDigests {
	return isSnapshotRecord(value) && isDigest(value.public) && isDigest(value.full);
}

function validRoutingLayout({ shardedRouting, routingLayout }: Partial<ContentDescriptor>) {
	if (shardedRouting === undefined) return routingLayout === undefined;
	return (
		routingLayout === currentRoutingLayout &&
		Array.isArray(shardedRouting) &&
		shardedRouting.every((edition) => edition === 'public' || edition === 'full')
	);
}

export type RoutingLoadState = 'load' | 'pending' | 'ready';
interface SnapshotEntry<T> {
	result: Promise<T>;
	ready: boolean;
}

export function isPublicApplicationAsset(pathname: string) {
	return (
		pathname.startsWith('/_app/') || pathname.startsWith('/fonts/') || pathname === '/favicon.ico'
	);
}

export function assetUrlPath(file: string) {
	return '/' + file.split('/').map(encodeURIComponent).join('/');
}

/** Internal content is accessible only through the trusted ASSETS binding. */
export function isInternalContentPath(pathname: string) {
	return matchesNamespace(pathname, /^\/(?:_content|_published)(?:\/|$)/i);
}

function matchesNamespace(pathname: string, namespace: RegExp) {
	for (let attempt = 0; attempt < 4; attempt++) {
		pathname = pathname.replace(/\/+/g, '/');
		if (namespace.test(pathname)) return true;
		const normalized = new URL(pathname, 'https://content.invalid').pathname;
		if (namespace.test(normalized)) return true;
		try {
			const decoded = decodeURIComponent(pathname);
			if (decoded === pathname) return false;
			pathname = decoded;
		} catch {
			return true;
		}
	}
	return true;
}

async function internalJson(binding: AssetBinding, origin: string, pathname: string) {
	const response = await binding.fetch(new Request(new URL(pathname, origin)));
	if (response.status !== 200) throw new Error('Content snapshot unavailable');
	return response.json() as Promise<unknown>;
}

/** Re-read the small pointer: a new deployment cannot inherit an old isolate's pointer. */
export async function contentDescriptor(
	binding: AssetBinding,
	origin: string
): Promise<ContentDescriptor> {
	const value = (await internalJson(
		binding,
		origin,
		'/_content/current.json'
	)) as Partial<ContentDescriptor> | null;
	if (
		!value ||
		value.schemaVersion !== 1 ||
		!validRoutingLayout(value) ||
		(value.coursePackages !== undefined &&
			value.coursePackages !== true &&
			value.coursePackages !== 'per-course') ||
		!isDigest(value.applicationVersion) ||
		!isEditionDigests(value.snapshots) ||
		(value.manifestHtmlKeys !== undefined && !isEditionDigests(value.manifestHtmlKeys)) ||
		(value.publicHome !== undefined &&
			(!value.publicHome ||
				(value.publicHome.link !== null &&
					(typeof value.publicHome.link !== 'string' || /[\r\n]/.test(value.publicHome.link)))))
	)
		throw new Error('Invalid content snapshot descriptor');
	return value as ContentDescriptor;
}

export function contentContext(
	descriptor: ContentDescriptor,
	edition: ContentContext['edition']
): ContentContext {
	return {
		edition,
		snapshot: descriptor.snapshots[edition],
		...(descriptor.manifestHtmlKeys && { manifestHtmlKey: descriptor.manifestHtmlKeys[edition] }),
		...(descriptor.shardedRouting?.includes(edition) && { shardedRouting: true }),
		applicationVersion: descriptor.applicationVersion
	};
}

function safePath(value: unknown): value is string {
	if (
		typeof value !== 'string' ||
		!value.startsWith('/') ||
		value.startsWith('//') ||
		value.includes('\\') ||
		/[\u0000-\u0020?#]/.test(value)
	)
		return false;
	const normalized = new URL(value, 'https://content.invalid');
	return normalized.pathname === value;
}

export function isSnapshotRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validAssetAliases(
	value: unknown,
	accepts?: (route: string, target: string) => boolean
): value is Record<string, string> {
	return (
		isSnapshotRecord(value) &&
		Object.entries(value).every(
			([route, target]) =>
				safePath(route) &&
				!isInternalContentPath(route) &&
				safePath(target) &&
				(route === target || !matchesNamespace(target, /^\/(?:_content|_files\/index)(?:\/|$)/i)) &&
				(!accepts || accepts(route, target))
		)
	);
}

export function readSnapshotJson<T>(
	binding: AssetBinding,
	origin: string,
	pathname: string,
	decode: (value: unknown) => T
) {
	return internalJson(binding, origin, pathname).then(decode);
}

export function snapshotJsonCache<T>(capacity: number) {
	const caches = new WeakMap<AssetBinding, Map<string, SnapshotEntry<T>>>();
	return function read(
		binding: AssetBinding,
		origin: string,
		pathname: string,
		decode: (value: unknown) => T,
		onLookup?: (state: RoutingLoadState) => void
	): Promise<T> {
		let cache = caches.get(binding);
		if (!cache) caches.set(binding, (cache = new Map()));
		const existing = cache.get(pathname);
		if (existing) {
			onLookup?.(existing.ready ? 'ready' : 'pending');
			return existing.result;
		}
		onLookup?.('load');
		const result = readSnapshotJson(binding, origin, pathname, decode);
		const entry = { result, ready: false };
		cache.set(pathname, entry);
		if (cache.size > capacity) cache.delete(cache.keys().next().value!);
		void result.then(
			() => {
				entry.ready = true;
			},
			() => {
				if (cache.get(pathname) === entry) cache.delete(pathname);
			}
		);
		return result;
	};
}

function parseRouting(
	input: unknown,
	edition: ContentContext['edition'],
	shard?: string
): ContentRouting {
	function belongsToShard(route: string) {
		return !shard || routingShard(route) === shard;
	}
	function acceptsAlias(path: string, target: string) {
		if (!belongsToShard(routePathname(path))) return false;
		return (
			edition === 'full' ||
			target.startsWith('/_published/') ||
			(path === target && isPublicApplicationAsset(path))
		);
	}
	const value = input as Partial<ContentRouting> | null;
	if (
		!value ||
		value.schemaVersion !== 1 ||
		!Array.isArray(value.routes) ||
		!value.routes.every(
			(route) => safePath(route) && !isInternalContentPath(route) && belongsToShard(route)
		) ||
		!validAssetAliases(value.assets, acceptsAlias)
	)
		throw new Error('Invalid content routing inventory');
	if (value.htmlKeys !== undefined) {
		const routes = new Set(value.routes);
		if (
			!isSnapshotRecord(value.htmlKeys) ||
			!Object.entries(value.htmlKeys).every(
				([route, hash]) => routes.has(route) && (hash === manifestDependency || isDigest(hash))
			)
		)
			throw new Error('Invalid content routing inventory');
	}
	return value as ContentRouting;
}

const readRouting = snapshotJsonCache<ContentRouting>(4);
const readRoutingShard = snapshotJsonCache<ContentRouting>(64);

export function contentRouting(
	binding: AssetBinding,
	origin: string,
	context: ContentContext,
	route: string,
	onLookup?: (state: RoutingLoadState) => void
): Promise<ContentRouting> {
	const root = `/_content/${context.edition}/${context.snapshot}/`;
	const shard = context.shardedRouting ? routingShard(route) : undefined;
	const read = shard ? readRoutingShard : readRouting;
	return read(
		binding,
		origin,
		root + (shard ?? 'routing.json'),
		(value) => parseRouting(value, context.edition, shard),
		onLookup
	);
}

export interface HtmlCache {
	match(request: Request): Promise<Response | undefined>;
	put(request: Request, response: Response): Promise<void>;
}

export interface BackgroundContext {
	waitUntil(promise: Promise<unknown>): void;
}

export function versionedResponse(response: Response, context: ContentContext) {
	const result = new Response(response.body, response);
	result.headers.set('X-Wisconsin-Content-Version', context.snapshot);
	result.headers.set('X-Wisconsin-Application-Version', context.applicationVersion);
	return result;
}

function htmlRequest(request: Request, routing: ContentRouting) {
	const url = new URL(request.url);
	let pathname: string;
	try {
		pathname = decodeURIComponent(url.pathname);
	} catch {
		return false;
	}
	return (
		request.method === 'GET' &&
		url.search === '' &&
		!request.headers.has('range') &&
		!/(?:no-cache|no-store)/i.test(request.headers.get('cache-control') ?? '') &&
		!/^\/(?:api|admin|login|logout)(?:\/|$)/.test(pathname) &&
		!url.pathname.endsWith('/__data.json') &&
		routing.routes.includes(url.pathname)
	);
}

/** Called after authentication for full requests, before security headers/cookies are added. */
export async function cachedHtml(
	request: Request,
	context: ContentContext,
	routing: ContentRouting,
	cache: HtmlCache | undefined,
	background: BackgroundContext,
	render: () => Promise<Response>
) {
	if (!cache || !htmlRequest(request, routing)) return render();
	const url = new URL(request.url);
	const input = routing.htmlKeys?.[url.pathname];
	const routeKey = input === manifestDependency ? context.manifestHtmlKey : input;
	const dependency = routeKey ? `dependency/${routeKey}` : `snapshot/${context.snapshot}`;
	url.pathname = `/_content/ssr/${context.applicationVersion}/${context.edition}/${dependency}/${encodeURIComponent(url.pathname)}`;
	const key = new Request(url, { method: 'GET' });
	try {
		const cached = await cache.match(key);
		if (cached) return cached;
	} catch {
		/* Cache availability must not become content availability. */
	}
	const response = await render();
	if (
		response.status === 200 &&
		response.headers.get('content-type')?.toLowerCase().includes('text/html') &&
		!/(?:private|no-cache|no-store)/i.test(response.headers.get('cache-control') ?? '') &&
		!response.headers.has('set-cookie') &&
		!response.headers.has('vary')
	) {
		const stored = response.clone();
		stored.headers.set('Cache-Control', 'public, max-age=3600');
		try {
			background.waitUntil(
				Promise.resolve()
					.then(() => cache.put(key, stored))
					.catch(() => undefined)
			);
		} catch {
			/* A closed background context cannot turn a rendered page into an error. */
		}
	}
	return response;
}
