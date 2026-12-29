import { afterAll, beforeAll, expect, test } from 'bun:test';
import { expect as browserExpect, type Browser } from '@playwright/test';
import { launchBrowser } from '../../tooling/lib/browser';

let browser: Browser;

beforeAll(async () => {
	browser = await launchBrowser();
});

afterAll(async () => {
	await browser?.close();
});

async function bundleAnalyticsClient(siteUrl: string, endpoint?: string) {
	const bundle = await Bun.build({
		entrypoints: ['./src/lib/analytics.ts'],
		target: 'browser',
		external: ['rrweb'],
		plugins: [
			{
				name: 'test-configuration',
				setup(build) {
					function provideJson(filter: RegExp, value: unknown) {
						build.onLoad({ filter }, () => ({ contents: JSON.stringify(value), loader: 'json' }));
					}
					provideJson(/\/analytics-config\.json$/, endpoint ? { siteId: '1', endpoint } : null);
					provideJson(/\/site-config\.json$/, { url: siteUrl });
					provideJson(/\/auth-config\.json$/, { enabled: true });
				}
			}
		]
	});
	expect(bundle.success).toBe(true);
	return bundle.outputs[0].text();
}

function serveRybbit(siteOrigin: string) {
	const requestHeaders: Headers[] = [];
	const preflightPaths: string[] = [];
	const events: Record<string, unknown>[] = [];
	const identities: Record<string, unknown>[] = [];
	const headers = {
		'Access-Control-Allow-Origin': siteOrigin,
		'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
		'Access-Control-Allow-Headers': 'Content-Type'
	};
	const server = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		async fetch(request) {
			const path = new URL(request.url).pathname;
			requestHeaders.push(request.headers);
			if (request.method === 'OPTIONS') {
				preflightPaths.push(path);
				return new Response(null, { status: 204, headers });
			}
			if (path === '/api/site/tracking-config/1')
				return Response.json({ trackUrlParams: false }, { headers });
			if (path === '/api/track') events.push(await request.json());
			else if (path === '/api/identify') identities.push(await request.json());
			else return new Response(null, { status: 404, headers });
			return Response.json({}, { headers });
		}
	});
	return { server, requestHeaders, preflightPaths, events, identities };
}

function startAnalyticsServers(
	accessStatus: number | 'disconnect',
	githubUsername?: string,
	disabledBy?: string
) {
	const accessCookies: (string | null)[] = [];
	const site = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		async fetch(request, server): Promise<Response> {
			const path = new URL(request.url).pathname;
			if (path === '/api/access') {
				accessCookies.push(request.headers.get('cookie'));
				// Playwright request interception would bypass the browser's CORS preflight.
				if (accessStatus === 'disconnect') {
					void server.stop(true);
					return Response.error();
				}
				return Response.json({ githubUsername }, { status: accessStatus });
			}
			if (path === '/analytics.js') {
				const siteUrl =
					disabledBy === 'preview' ? 'https://production.example.test' : server.url.href;
				const endpoint = disabledBy === 'config' ? undefined : rybbit.server.url.origin + '/api';
				const script = await bundleAnalyticsClient(siteUrl, endpoint);
				return new Response(script, { headers: { 'Content-Type': 'text/javascript' } });
			}
			if (path !== '/') return new Response(null, { status: 404 });
			return new Response(
				`<script type="module">
				import { initializeAnalytics } from '/analytics.js';
				await initializeAnalytics();
				document.documentElement.dataset.analyticsReady = 'true';
			</script>`,
				{ headers: { 'Content-Type': 'text/html' } }
			);
		}
	});
	// Separate ports exercise real CORS checks while sharing the site's cookie scope.
	const rybbit = serveRybbit(site.url.origin);
	return { site, rybbit, accessCookies };
}

function expectPageview(event: Record<string, unknown>, pathname: string, userId?: string) {
	expect(event).toMatchObject({ type: 'pageview', site_id: '1', pathname, querystring: '' });
	expect(event.user_id).toBe(userId);
}

test.each([
	{ name: 'signed in', status: 200, username: 'octocat', expectedUserId: 'octocat' },
	{ name: 'signed out', status: 401 },
	{ name: 'session unavailable', status: 503 },
	{ name: 'network failure', status: 'disconnect' as const },
	{ name: 'existing user without a username', status: 200 },
	{ name: 'storage opt-out', status: 200, username: 'octocat', disabledBy: 'storage' },
	{ name: 'window opt-out', status: 200, username: 'octocat', disabledBy: 'window' },
	{ name: 'unconfigured', status: 200, username: 'octocat', disabledBy: 'config' },
	{ name: 'preview origin', status: 200, username: 'octocat', disabledBy: 'preview' }
])('analytics: $name', async ({ status, username, expectedUserId, disabledBy }) => {
	const page = await browser.newPage();
	const failedRequests: string[] = [];
	page.on('requestfailed', (request) => failedRequests.push(new URL(request.url()).pathname));
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => {
		if (message.text().includes('CORS')) errors.push(message.text());
	});
	const { site, rybbit, accessCookies } = startAnalyticsServers(status, username, disabledBy);
	try {
		await page.addInitScript((disabledBy) => {
			localStorage.setItem('rybbit-user-id', 'previous-user');
			if (disabledBy === 'storage') localStorage.setItem('disable-rybbit', 'true');
			if (disabledBy === 'window') Object.assign(window, { __RYBBIT_OPTOUT__: true });
		}, disabledBy);
		await page.context().addCookies([{ name: 'session', value: 'private', url: site.url.origin }]);
		await page.goto(site.url.href);
		await browserExpect(page.locator('html')).toHaveAttribute('data-analytics-ready', 'true');
		expect(failedRequests).toEqual(status === 'disconnect' ? ['/api/access'] : []);
		expect(accessCookies).toEqual(disabledBy ? [] : ['session=private']);
		if (disabledBy) {
			expect(rybbit.requestHeaders).toHaveLength(0);
			expect(errors).toEqual([]);
			return;
		}

		await browserExpect.poll(() => rybbit.events.length).toBe(1);
		expectPageview(rybbit.events[0], '/', expectedUserId);
		expect(await page.evaluate(() => localStorage.getItem('rybbit-user-id'))).toBe(
			expectedUserId ?? null
		);
		if (expectedUserId) {
			await browserExpect.poll(() => rybbit.identities.length).toBe(1);
			expect(rybbit.identities[0]).toMatchObject({ site_id: '1', user_id: expectedUserId });
		} else expect(rybbit.identities).toHaveLength(0);

		await page.evaluate(() => history.pushState({}, '', '/next?excludedByRybbit=true'));
		await browserExpect.poll(() => rybbit.events.length).toBe(2);
		expectPageview(rybbit.events[1], '/next', expectedUserId);

		expect(rybbit.preflightPaths).toContain('/api/track');
		if (expectedUserId) expect(rybbit.preflightPaths).toContain('/api/identify');
		for (const headers of rybbit.requestHeaders) {
			expect(headers.get('origin')).toBe(site.url.origin);
			expect(headers.has('cookie')).toBe(false);
			expect(headers.has('authorization')).toBe(false);
		}
		expect(errors).toEqual([]);
	} finally {
		await page.close();
		site.stop(true);
		rybbit.server.stop(true);
	}
});
