import { authenticateRequest } from './gate';
import type { AuthEnv } from './auth';
import { coursePackages, coursePackagePath, type ScopedContent } from './course-packages';
import { isFileBrowserPath } from './publication';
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
	type HtmlCache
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

export function createContentWorker(app: RuntimeApp, cache?: HtmlCache) {
	return {
		fetch(request: Request, env: RuntimeEnv, background: BackgroundContext) {
			const url = new URL(request.url);
			let pointer: ReturnType<typeof contentDescriptor> | undefined;
			const descriptor = () => (pointer ??= contentDescriptor(env.ASSETS, url.origin));
			async function serve(
				edition: ContentContext['edition'],
				published: boolean,
				scope?: ScopedContent
			) {
				const selected = await descriptor();
				const context = { ...contentContext(selected, edition), scope };
				const reading = request.method === 'GET' || request.method === 'HEAD';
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
					const asset = await env.ASSETS.fetch(
						new Request(new URL(path, url.origin), { method: request.method })
					);
					if (asset.status === 200) {
						const headers = new Headers({
							'Content-Type': 'text/html',
							'X-SvelteKit-Page': 'true'
						});
						if (selected.publicHome.link) headers.set('Link', selected.publicHome.link);
						return versionedResponse(new Response(asset.body, { headers }), context);
					}
				}
				const routing = await contentRouting(env.ASSETS, url.origin, context);
				const routePath = url.pathname.endsWith('/__data.json')
					? url.pathname.slice(0, -'/__data.json'.length) || '/'
					: url.pathname.replace(/\/$/, '') || '/';
				let route = routing.routes.includes(routePath);
				let target = Object.hasOwn(routing.assets, url.pathname)
					? routing.assets[url.pathname]
					: undefined;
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
					const response = await env.ASSETS.fetch(assetAliasRequest(request, target));
					if (
						(published || scope) &&
						response.status >= 300 &&
						response.status < 400 &&
						response.status !== 304
					)
						return new Response('Publication unavailable', { status: 503 });
					if (response.status !== 404 || published || scope)
						return versionedResponse(response, context);
				}
				// Trust is carried in an object supplied by this Worker, never a request field.
				const trustedEnv = { ...env, WISCONSIN_CONTENT_CONTEXT: context };
				return versionedResponse(
					await cachedHtml(request, context, routing, scope ? undefined : cache, background, () =>
						app.fetch(request, trustedEnv, background)
					),
					context
				);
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
						const inventory = await coursePackages(env.ASSETS, url.origin, selected);
						const courses = Object.fromEntries(
							access.courses
								.filter((course) => Object.hasOwn(inventory, course))
								.sort()
								.map((course) => [course, inventory[course]])
						);
						return (await serve('public', false, { full: selected.snapshots.full, courses }))!;
					}
					return (await serve('full', false))!;
				},
				() => serve('public', true)
			);
		}
	};
}
