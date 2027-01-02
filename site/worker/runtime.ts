import { authenticateRequest } from './gate';
import { isMcpRequest } from './mcp-auth';
import { mcpPath } from './mcp-config';
import { serveMcp } from './mcp';
import type { AuthEnv } from './auth';
import { coursePackages, coursePackagePath, type ScopedContent } from './course-packages';
import { isFileBrowserPath } from '../src/lib/course-paths.js';
import { publicResponse } from './publication';
import { routePathname } from './routing-shards';
import { createServerTiming } from './server-timing';
import {
	cachedHtml,
	contentContext,
	contentDescriptor,
	contentRouting,
	publicHomeAssetPath,
	versionedResponse,
	type AssetBinding,
	type BackgroundContext,
	type ContentContext,
	type HtmlCache,
	type RoutingLoadState
} from './content-runtime';

export interface RuntimeEnv extends AuthEnv {
	ASSETS: AssetBinding;
	WISCONSIN_CONTENT_CONTEXT?: ContentContext;
}

export interface RuntimeApp {
	fetch(request: Request, env: RuntimeEnv, context: BackgroundContext): Promise<Response>;
}

/** Preserve file transfer semantics without forwarding session or authorization headers. */
export function assetAliasRequest(request: Request, target?: string) {
	const url = new URL(request.url);
	url.pathname = target ?? url.pathname;
	url.search = '';
	const headers = new Headers();
	for (const name of [
		'range',
		'if-range',
		'if-none-match',
		'if-modified-since',
		'if-match',
		'if-unmodified-since'
	]) {
		const value = request.headers.get(name);
		if (value !== null) headers.set(name, value);
	}
	return new Request(url, { method: request.method, headers });
}

interface PublicApplication {
	version: string;
	directAssets: readonly string[];
	routedAssets: readonly string[];
}

function isAssetRedirect(response: Response) {
	return response.status >= 300 && response.status < 400 && response.status !== 304;
}

export function createContentWorker(
	app: RuntimeApp,
	cache?: HtmlCache,
	publicApplication?: PublicApplication | null
) {
	const directAssets = new Set(publicApplication?.directAssets);
	const applicationAssets = new Set([...directAssets, ...(publicApplication?.routedAssets ?? [])]);
	return {
		async fetch(request: Request, env: RuntimeEnv, background: BackgroundContext) {
			const url = new URL(request.url);
			if (
				publicApplication &&
				url.origin === env.ORIGIN &&
				(request.method === 'GET' || request.method === 'HEAD') &&
				directAssets.has(url.pathname)
			) {
				const timing = createServerTiming();
				const endAsset = timing.start('twiki-asset');
				let asset: Response;
				try {
					asset = await env.ASSETS.fetch(assetAliasRequest(request));
				} catch {
					asset = new Response('Publication unavailable', { status: 503 });
				}
				endAsset();
				if (isAssetRedirect(asset))
					asset = new Response('Publication unavailable', { status: 503 });
				const response = publicResponse(asset, request);
				response.headers.set('X-Wisconsin-Application-Version', publicApplication.version);
				if (response.ok || response.status === 304) timing.appendTo(response.headers);
				return response;
			}
			let pointer: ReturnType<typeof contentDescriptor> | undefined;
			const descriptor = () => (pointer ??= contentDescriptor(env.ASSETS, url.origin));
			async function serve(
				edition: ContentContext['edition'],
				published: boolean,
				scope?: ScopedContent
			) {
				const reading = request.method === 'GET' || request.method === 'HEAD';
				const timing =
					published &&
					reading &&
					(url.pathname === '/' || url.pathname.startsWith('/_app/immutable/'))
						? createServerTiming()
						: undefined;
				const endDescriptor = timing?.start('twiki-descriptor');
				const selected = await descriptor();
				endDescriptor?.();
				const context = { ...contentContext(selected, edition), scope };
				if (!published && url.pathname === mcpPath && isMcpRequest(env, url.pathname))
					return serveMcp(request, env.ASSETS, context);
				const versionResponse = (response: Response) => {
					const versioned = versionedResponse(response, context);
					if (versioned.ok || versioned.status === 304) timing?.appendTo(versioned.headers);
					return versioned;
				};
				if (
					published &&
					reading &&
					selected.publicHome &&
					url.pathname === '/' &&
					!url.search &&
					!request.headers.has('range') &&
					!request.headers.has('if-none-match') &&
					!request.headers.has('if-match') &&
					!request.headers.has('if-modified-since') &&
					!request.headers.has('if-unmodified-since')
				) {
					const path = publicHomeAssetPath(context.snapshot, context.applicationVersion);
					const endHome = timing?.start('twiki-home');
					const asset = await env.ASSETS.fetch(
						new Request(new URL(path, url.origin), { method: request.method })
					);
					endHome?.();
					if (asset.status === 200) {
						const headers = new Headers({
							'Content-Type': 'text/html',
							'X-SvelteKit-Page': 'true'
						});
						if (selected.publicHome.link) headers.set('Link', selected.publicHome.link);
						return versionResponse(new Response(asset.body, { headers }));
					}
				}
				const endRouting = timing?.start('twiki-routing');
				let routingState: RoutingLoadState | undefined;
				const routePath = routePathname(url.pathname);
				const routing = await contentRouting(
					env.ASSETS,
					url.origin,
					context,
					routePath,
					endRouting
						? (state) => {
								routingState = state;
							}
						: undefined
				);
				endRouting?.(routingState);
				let route = routing.routes.includes(routePath);
				let target = Object.hasOwn(routing.assets, url.pathname)
					? routing.assets[url.pathname]
					: undefined;
				if (edition === 'public' && target === url.pathname && !applicationAssets.has(target))
					return new Response('Publication unavailable', { status: 503 });
				if (scope) {
					if (routePath === '/admin/access') return new Response('Forbidden', { status: 403 });
					if (!reading) return new Response('Method not allowed', { status: 405 });
					const search = /^\/pagefind\/courses\/([^/]+)\/(.+)$/.exec(url.pathname);
					if (search) {
						const [, segment, file] = search;
						const course = decodeURIComponent(segment);
						if (
							Object.hasOwn(scope.courses, course) &&
							scope.courses[course].search &&
							file
								.split('/')
								.every((part) => /^[a-z0-9_.-]+$/i.test(part) && part !== '.' && part !== '..')
						) {
							target =
								'/_content/full/' +
								scope.full +
								'/' +
								coursePackagePath(course) +
								'/pagefind/' +
								file;
						}
					}
					const packages = Object.values(scope.courses);
					for (const course of packages) {
						if (Object.hasOwn(course.assets, url.pathname)) {
							target = course.assets[url.pathname];
							break;
						}
					}
					route ||=
						routePath.startsWith('/tags/') ||
						packages.some((course) => course.routes.includes(routePath));
					if (!target && !route) return new Response('Not found', { status: 404 });
				}
				if (published && (!reading || (!route && !target)))
					return isFileBrowserPath(url.pathname)
						? new Response('Not found', { status: 404 })
						: null;
				if (reading && !route && (!scope || target)) {
					if (isFileBrowserPath(url.pathname) && !target)
						return new Response('Not found', { status: 404 });
					const endAsset = timing?.start('twiki-asset');
					const response = await env.ASSETS.fetch(assetAliasRequest(request, target));
					endAsset?.();
					if ((published || scope) && isAssetRedirect(response))
						return new Response('Publication unavailable', { status: 503 });
					if (response.status !== 404 || published || scope) return versionResponse(response);
				}
				// Trust is carried in an object supplied by this Worker, never a request field.
				const trustedEnv = { ...env, WISCONSIN_CONTENT_CONTEXT: context };
				const endHtml = timing?.start('twiki-html');
				const response = await cachedHtml(
					request,
					context,
					routing,
					scope ? undefined : cache,
					background,
					() => app.fetch(request, trustedEnv, background)
				);
				endHtml?.();
				return versionResponse(response);
			}
			return authenticateRequest(
				request,
				env,
				async (access) => {
					// The login page's maintained font is independent of course snapshots.
					if (
						['GET', 'HEAD'].includes(request.method) &&
						url.pathname === '/fonts/OverusedGrotesk-VF.woff2'
					)
						return env.ASSETS.fetch(request);
					if (typeof access === 'object' && access) {
						const selected = await descriptor();
						const courses = await coursePackages(env.ASSETS, url.origin, selected, access.courses);
						return (await serve('public', false, { full: selected.snapshots.full, courses }))!;
					}
					return (await serve('full', false))!;
				},
				() => serve('public', true)
			);
		}
	};
}
