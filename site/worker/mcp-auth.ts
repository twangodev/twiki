import { oauthProvider } from '@better-auth/oauth-provider';
import { betterAuth } from 'better-auth/minimal';
import { z } from 'zod';
import { mcpReaderAccess, tokenHash } from './mcp-access';
import { mcpEnabled, mcpPath, readScope, resourceMetadata } from './mcp-config';
import { accessForUser } from './access';
import { authOptions, type AuthEnv } from './auth';
import { copyCookies, postAuth, redirect, sameOrigin, signIn } from './auth-routes';
import { consentPage, loginPage } from './login';

const scopes = [readScope, 'offline_access'];
const clientRegistration = z.looseObject({
	redirect_uris: z.array(z.url({ protocol: /^https?$/ })).min(1)
});
const registrationPath = '/api/auth/oauth2/register';
const authorizationPath = '/api/auth/oauth2/authorize';
const endpoints = new Set([
	mcpPath,
	'/mcp/login',
	'/mcp/consent',
	resourceMetadata,
	resourceMetadata + mcpPath,
	'/.well-known/oauth-authorization-server/api/auth',
	'/api/auth/.well-known/oauth-authorization-server',
	authorizationPath,
	registrationPath,
	'/api/auth/oauth2/token',
	'/api/auth/oauth2/revoke',
	'/api/auth/oauth2/introspect',
	'/api/auth/callback/github'
]);

export function isMcpRequest(env: AuthEnv, path: string) {
	return endpoints.has(path) && mcpEnabled(env) && !!env.DB;
}

function createMcpAuth(env: AuthEnv) {
	const resource = env.ORIGIN + mcpPath;
	return betterAuth({
		...authOptions(env),
		plugins: [
			oauthProvider({
				loginPage: '/mcp/login',
				consentPage: '/mcp/consent',
				scopes,
				grantTypes: ['authorization_code', 'refresh_token'],
				resources: [resource],
				clientRegistrationDefaultResources: [resource],
				clientRegistrationRequirePKCE: true,
				allowDynamicClientRegistration: true,
				allowUnauthenticatedClientRegistration: true,
				allowPublicClientPrelogin: true,
				disableJwtPlugin: true,
				storeTokens: { hash: (token, type) => tokenHash(env, token, type) }
			})
		]
	});
}

type McpAuth = ReturnType<typeof createMcpAuth>;

function protectedResource(request: Request, env: AuthEnv) {
	if (request.method !== 'GET' && request.method !== 'HEAD')
		return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
	const metadata = Response.json({
		resource: env.ORIGIN + mcpPath,
		authorization_servers: [env.ORIGIN + '/api/auth'],
		scopes_supported: scopes,
		bearer_methods_supported: ['header']
	});
	return request.method === 'HEAD' ? new Response(null, metadata) : metadata;
}

async function registerClient(request: Request, auth: McpAuth) {
	if (
		request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
	)
		return Response.json({ error: 'invalid_client_metadata' }, { status: 415 });
	const metadata = clientRegistration.safeParse(await request.json().catch(() => null));
	if (!metadata.success)
		return Response.json({ error: 'invalid_client_metadata' }, { status: 400 });
	const native = metadata.data.redirect_uris.some((uri) => new URL(uri).protocol === 'http:');
	return postAuth(request, auth, registrationPath, {
		...(native && { application_type: 'native' }),
		...metadata.data
	});
}

async function submitConsent(request: Request, auth: McpAuth) {
	const form = await request.formData();
	const result = await postAuth(request, auth, '/api/auth/oauth2/consent', {
		accept: form.get('decision') === 'allow',
		oauth_query: form.get('oauth_query')
	});
	if (!result.ok) return result;
	const { url } = (await result.json()) as { url: string };
	return redirect(url, result.headers);
}

async function consent(request: Request, env: AuthEnv, auth: McpAuth, cookies: Headers) {
	if (request.method === 'POST' && !sameOrigin(request))
		return new Response('Forbidden', { status: 403 });
	const { headers, response: signedIn } = await auth.api.getSession({
		headers: request.headers,
		returnHeaders: true
	});
	copyCookies(headers, cookies);
	if (!signedIn || !(await accessForUser(env, signedIn.user.id)))
		return new Response('Sign in again and reconnect your client.', { status: 401 });

	if (request.method === 'POST') return submitConsent(request, auth);

	const query = new URL(request.url).searchParams;
	const client = await auth.api.getOAuthClientPublicPrelogin({
		body: { client_id: query.get('client_id') ?? '', oauth_query: query.toString() },
		asResponse: true
	});
	if (!client.ok)
		return new Response('This connection request is invalid or expired.', { status: 400 });
	const callback = query.get('redirect_uri');
	if (!callback || !URL.canParse(callback))
		return new Response('Invalid callback.', { status: 400 });
	const { client_name } = (await client.json()) as { client_name?: string };
	return consentPage({
		site: env.SITE_NAME ?? 'twiki',
		client: client_name || 'An MCP client',
		reader: signedIn.user.githubUsername ?? signedIn.user.name,
		destination: new URL(callback).origin,
		oauthQuery: query.toString()
	});
}

export async function handleMcpAuth(request: Request, env: AuthEnv, cookies: Headers) {
	const url = new URL(request.url);
	if (url.pathname === mcpPath) return mcpReaderAccess(request, env);
	if (url.pathname === resourceMetadata || url.pathname === resourceMetadata + mcpPath)
		return protectedResource(request, env);
	const auth = createMcpAuth(env);
	if (url.pathname === registrationPath && request.method === 'POST')
		return registerClient(request, auth);
	if (
		url.pathname === authorizationPath &&
		request.method === 'GET' &&
		!url.searchParams.has('resource')
	) {
		url.searchParams.set('resource', env.ORIGIN + mcpPath);
		return auth.handler(new Request(url, request));
	}
	if (url.pathname === '/mcp/login' || url.pathname === '/mcp/consent') {
		if (request.method !== 'GET' && request.method !== 'POST')
			return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
		if (url.pathname === '/mcp/consent') return consent(request, env, auth, cookies);
		if (request.method === 'POST') return signIn(request, auth);
		return loginPage(
			'/',
			false,
			env.SITE_NAME,
			'Sign in to review the request to read your notes.',
			url.searchParams.toString()
		);
	}
	return auth.handler(request);
}
