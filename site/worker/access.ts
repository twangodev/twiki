import { and, desc, eq, isNotNull, or } from 'drizzle-orm';
import { database } from '../database';
import { account, courseAccess, siteAccess } from '../database/schema';
import type { AuthEnv } from './auth';
import type { D1Database } from '@cloudflare/workers-types';

export async function isOwner(binding: D1Database, userId: string, ownerId: string) {
	return Boolean(
		await database(binding)
			.select({ id: account.id })
			.from(account)
			.where(
				and(
					eq(account.userId, userId),
					eq(account.providerId, 'github'),
					eq(account.accountId, ownerId)
				)
			)
			.get()
	);
}

export interface ScopedAccess {
	courses: string[];
}

export type ReaderAccess = 'owner' | 'member' | ScopedAccess;

export async function isGithubAllowed(env: AuthEnv, githubId: string) {
	if (githubId === env.OWNER_GITHUB_ID) return true;
	const db = database(env.DB);
	const [all, scoped] = await db.batch([
		db
			.select({ id: siteAccess.githubId })
			.from(siteAccess)
			.where(eq(siteAccess.githubId, githubId)),
		db
			.select({ id: courseAccess.githubId })
			.from(courseAccess)
			.where(eq(courseAccess.githubId, githubId))
	]);
	return all.length > 0 || scoped.length > 0;
}

export async function accessForUser(env: AuthEnv, userId: string): Promise<ReaderAccess | null> {
	const owner = eq(account.accountId, env.OWNER_GITHUB_ID);
	const match = await database(env.DB)
		.select({ accountId: account.accountId, courses: courseAccess.courses })
		.from(account)
		.leftJoin(siteAccess, eq(siteAccess.githubId, account.accountId))
		.leftJoin(courseAccess, eq(courseAccess.githubId, account.accountId))
		.where(
			and(
				eq(account.userId, userId),
				eq(account.providerId, 'github'),
				or(owner, isNotNull(siteAccess.githubId), isNotNull(courseAccess.githubId))
			)
		)
		.orderBy(desc(owner))
		.limit(1)
		.get();
	if (!match) return null;
	if (match.accountId === env.OWNER_GITHUB_ID) return 'owner';
	return match.courses === null ? 'member' : { courses: match.courses };
}
