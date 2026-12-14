import { betterAuth } from 'better-auth/minimal';
import type { BetterAuthOptions } from 'better-auth';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { APIError } from 'better-auth/api';
import type { D1Database } from '@cloudflare/workers-types';
import { accessForUser, isGithubAllowed } from './access';
import { database } from '../database';
export { isOwner } from './access';

export interface AuthEnv {
	DB: D1Database;
	ORIGIN: string;
	DISABLE_ANALYTICS?: string;
	AUTH_MODE?: 'none' | 'github';
	MCP_ENABLED?: string;
	SITE_NAME?: string;
	SITE_DESCRIPTION?: string;
	ANALYTICS_SITE_ID?: string;
	ANALYTICS_ENDPOINT?: string;
	GITHUB_CLIENT_ID: string;
	GITHUB_CLIENT_SECRET: string;
	BETTER_AUTH_SECRET: string;
	OWNER_GITHUB_ID: string;
}

export function authOptions(env: AuthEnv) {
	if (
		!env.DB ||
		!env.ORIGIN ||
		!env.GITHUB_CLIENT_ID ||
		!env.GITHUB_CLIENT_SECRET ||
		!env.BETTER_AUTH_SECRET ||
		env.BETTER_AUTH_SECRET.length < 32 ||
		!/^\d+$/.test(env.OWNER_GITHUB_ID ?? '')
	) {
		throw new Error('Authentication configuration is incomplete');
	}
	return {
		appName: env.SITE_NAME ?? 'twiki',
		baseURL: env.ORIGIN,
		secret: env.BETTER_AUTH_SECRET,
		database: drizzleAdapter(database(env.DB), { provider: 'sqlite' }),
		trustedOrigins: [env.ORIGIN],
		emailAndPassword: { enabled: false },
		// OAuth mapping requires an input field; auth-routes.ts blocks client profile updates.
		user: { additionalFields: { githubUsername: { type: 'string', required: false } } },
		account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
		session: { cookieCache: { enabled: false }, expiresIn: 60 * 60 * 24 * 7 },
		rateLimit: { enabled: true, storage: 'database' },
		advanced: {
			useSecureCookies: new URL(env.ORIGIN).protocol === 'https:',
			ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] }
		},
		socialProviders: {
			github: {
				clientId: env.GITHUB_CLIENT_ID,
				clientSecret: env.GITHUB_CLIENT_SECRET,
				// Refresh renamed GitHub accounts and populate usernames for existing users.
				overrideUserInfoOnSignIn: true,
				async mapProfileToUser(profile) {
					if (!(await isGithubAllowed(env, String(profile.id)))) {
						throw new APIError('FORBIDDEN', { message: 'This account does not have access.' });
					}
					return { githubUsername: profile.login };
				}
			}
		},
		databaseHooks: {
			account: {
				create: {
					before: async (account) =>
						account.providerId === 'github' && (await isGithubAllowed(env, account.accountId))
				}
			},
			session: {
				create: { before: async (session) => Boolean(await accessForUser(env, session.userId)) }
			}
		}
	} satisfies BetterAuthOptions;
}

export function createAuth(env: AuthEnv) {
	return betterAuth(authOptions(env));
}
