import { makeSignature } from 'better-auth/crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { database } from '../database';
import { oauthAccessToken, oauthClient, session } from '../database/schema';
import { accessForUser } from './access';
import type { AuthEnv } from './auth';
import { mcpPath, readScope, resourceMetadata } from './mcp-config';

export function tokenHash(env: AuthEnv, token: string, type: string) {
	return makeSignature(JSON.stringify([env.ORIGIN, type, token]), env.BETTER_AUTH_SECRET);
}

function challenge(env: AuthEnv, error?: 'invalid_token' | 'insufficient_scope') {
	const metadata = env.ORIGIN + resourceMetadata + mcpPath;
	const header = `Bearer resource_metadata="${metadata}", scope="${readScope}"`;
	return Response.json(
		{ error: error ?? 'unauthorized' },
		{
			status: error === 'insufficient_scope' ? 403 : 401,
			headers: { 'WWW-Authenticate': error ? `${header}, error="${error}"` : header }
		}
	);
}

async function activeGrant(env: AuthEnv, token: string) {
	const hash = await tokenHash(env, token, 'access_token');
	const grant = await database(env.DB)
		.select({
			userId: session.userId,
			sessionExpiresAt: session.expiresAt,
			expiresAt: oauthAccessToken.expiresAt,
			scopes: oauthAccessToken.scopes
		})
		.from(oauthAccessToken)
		.innerJoin(session, eq(session.id, oauthAccessToken.sessionId))
		.innerJoin(oauthClient, eq(oauthClient.clientId, oauthAccessToken.clientId))
		.where(
			and(
				eq(oauthAccessToken.token, hash),
				eq(oauthAccessToken.resources, JSON.stringify([env.ORIGIN + mcpPath])),
				eq(oauthAccessToken.userId, session.userId),
				isNull(oauthAccessToken.revoked),
				isNull(oauthAccessToken.confirmation),
				eq(oauthClient.disabled, false)
			)
		)
		.get();
	const now = new Date();
	if (grant && grant.expiresAt > now && grant.sessionExpiresAt > now) return grant;
}

export async function mcpReaderAccess(request: Request, env: AuthEnv) {
	const origin = request.headers.get('origin');
	if (origin !== null && origin !== env.ORIGIN) return new Response('Forbidden', { status: 403 });
	const token = /^Bearer +([^\s,]+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
	if (!token) return challenge(env);
	const grant = await activeGrant(env, token);
	if (!grant) return challenge(env, 'invalid_token');
	const scopes: unknown = JSON.parse(grant.scopes);
	if (!Array.isArray(scopes) || !scopes.includes(readScope))
		return challenge(env, 'insufficient_scope');
	return (await accessForUser(env, grant.userId)) ?? challenge(env, 'invalid_token');
}
