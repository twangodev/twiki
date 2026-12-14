import { sql } from 'drizzle-orm';
import {
	check,
	customType,
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';

const isoDate = customType<{ data: Date; driverData: string }>({
	dataType: () => 'date',
	toDriver: (value) => value.toISOString(),
	fromDriver: (value) => new Date(value)
});
const bigint = customType<{ data: number; driverData: number }>({ dataType: () => 'bigint' });

export const user = sqliteTable('user', {
	id: text().primaryKey().notNull(),
	name: text().notNull(),
	githubUsername: text(),
	email: text().notNull().unique(),
	emailVerified: integer({ mode: 'boolean' }).notNull(),
	image: text(),
	createdAt: isoDate().notNull(),
	updatedAt: isoDate().notNull()
});

export const session = sqliteTable(
	'session',
	{
		id: text().primaryKey().notNull(),
		expiresAt: isoDate().notNull(),
		token: text().notNull().unique(),
		createdAt: isoDate().notNull(),
		updatedAt: isoDate().notNull(),
		ipAddress: text(),
		userAgent: text(),
		userId: text()
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' })
	},
	(table) => [index('session_userId_idx').on(table.userId)]
);

export const account = sqliteTable(
	'account',
	{
		id: text().primaryKey().notNull(),
		issuer: text().notNull(),
		accountId: text().notNull(),
		providerId: text().notNull(),
		userId: text()
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accessToken: text(),
		refreshToken: text(),
		idToken: text(),
		accessTokenExpiresAt: isoDate(),
		refreshTokenExpiresAt: isoDate(),
		scope: text(),
		password: text(),
		createdAt: isoDate().notNull(),
		updatedAt: isoDate().notNull()
	},
	(table) => [
		index('account_userId_idx').on(table.userId),
		uniqueIndex('account_issuer_accountId_uidx').on(table.issuer, table.accountId)
	]
);

export const verification = sqliteTable(
	'verification',
	{
		id: text().primaryKey().notNull(),
		identifier: text().notNull(),
		value: text().notNull(),
		expiresAt: isoDate().notNull(),
		createdAt: isoDate().notNull(),
		updatedAt: isoDate().notNull()
	},
	(table) => [index('verification_identifier_idx').on(table.identifier)]
);

export const rateLimit = sqliteTable('rateLimit', {
	id: text().primaryKey().notNull(),
	key: text().notNull().unique(),
	count: integer().notNull(),
	lastRequest: bigint().notNull()
});

export const siteAccess = sqliteTable('siteAccess', {
	githubId: text().primaryKey().notNull(),
	githubLogin: text().notNull(),
	createdAt: integer().notNull()
});

export const courseAccess = sqliteTable(
	'courseAccess',
	{
		githubId: text().primaryKey().notNull(),
		githubLogin: text().notNull(),
		createdAt: integer().notNull(),
		courses: text({ mode: 'json' }).$type<string[]>().notNull()
	},
	(table) => [
		check(
			'course_access_nonempty',
			sql`json_valid(${table.courses}) AND json_type(${table.courses}) = 'array' AND json_array_length(${table.courses}) > 0`
		)
	]
);

export const oauthClient = sqliteTable(
	'oauthClient',
	{
		id: text().primaryKey().notNull(),
		clientId: text().notNull().unique(),
		clientSecret: text(),
		clientDiscoveryId: text(),
		disabled: integer({ mode: 'boolean' }),
		skipConsent: integer({ mode: 'boolean' }),
		enableEndSession: integer({ mode: 'boolean' }),
		subjectType: text(),
		scopes: text(),
		clientCredentialsScopes: text(),
		userId: text().references(() => user.id, { onDelete: 'cascade' }),
		createdAt: isoDate(),
		updatedAt: isoDate(),
		name: text(),
		uri: text(),
		icon: text(),
		contacts: text(),
		tos: text(),
		policy: text(),
		softwareId: text(),
		softwareVersion: text(),
		softwareStatement: text(),
		redirectUris: text().notNull(),
		postLogoutRedirectUris: text(),
		backchannelLogoutUri: text(),
		backchannelLogoutSessionRequired: integer({ mode: 'boolean' }),
		tokenEndpointAuthMethod: text(),
		applicationType: text(),
		jwks: text(),
		jwksUri: text(),
		grantTypes: text(),
		responseTypes: text(),
		requirePKCE: integer({ mode: 'boolean' }),
		dpopBoundAccessTokens: integer({ mode: 'boolean' }),
		referenceId: text(),
		metadata: text()
	},
	(table) => [index('oauthClient_userId_idx').on(table.userId)]
);

export const oauthResource = sqliteTable('oauthResource', {
	id: text().primaryKey().notNull(),
	identifier: text().notNull().unique(),
	name: text().notNull(),
	accessTokenTtl: integer(),
	refreshTokenTtl: integer(),
	signingAlgorithm: text(),
	signingKeyId: text(),
	allowedScopes: text(),
	customClaims: text(),
	dpopBoundAccessTokensRequired: integer({ mode: 'boolean' }),
	disabled: integer({ mode: 'boolean' }),
	createdAt: isoDate(),
	updatedAt: isoDate(),
	policyVersion: integer(),
	metadata: text()
});

export const oauthClientResource = sqliteTable(
	'oauthClientResource',
	{
		id: text().primaryKey().notNull(),
		clientId: text()
			.notNull()
			.references(() => oauthClient.clientId, { onDelete: 'cascade' }),
		resourceId: text()
			.notNull()
			.references(() => oauthResource.identifier, { onDelete: 'cascade' }),
		metadata: text(),
		createdAt: isoDate()
	},
	(table) => [
		index('oauthClientResource_clientId_idx').on(table.clientId),
		index('oauthClientResource_resourceId_idx').on(table.resourceId),
		uniqueIndex('oauthClientResource_clientId_resourceId_uidx').on(table.clientId, table.resourceId)
	]
);

export const oauthRefreshToken = sqliteTable(
	'oauthRefreshToken',
	{
		id: text().primaryKey().notNull(),
		token: text().notNull().unique(),
		clientId: text()
			.notNull()
			.references(() => oauthClient.clientId, { onDelete: 'cascade' }),
		sessionId: text().references(() => session.id, { onDelete: 'set null' }),
		userId: text()
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		referenceId: text(),
		authorizationCodeId: text(),
		resources: text(),
		requestedUserInfoClaims: text(),
		expiresAt: isoDate().notNull(),
		createdAt: isoDate().notNull(),
		revoked: isoDate(),
		rotatedAt: isoDate(),
		rotationReplayResponse: text(),
		rotationReplayExpiresAt: isoDate(),
		authTime: isoDate(),
		confirmation: text(),
		scopes: text().notNull()
	},
	(table) => [
		index('oauthRefreshToken_clientId_idx').on(table.clientId),
		index('oauthRefreshToken_sessionId_idx').on(table.sessionId),
		index('oauthRefreshToken_userId_idx').on(table.userId),
		index('oauthRefreshToken_authorizationCodeId_idx').on(table.authorizationCodeId)
	]
);

export const oauthAccessToken = sqliteTable(
	'oauthAccessToken',
	{
		id: text().primaryKey().notNull(),
		token: text().notNull().unique(),
		clientId: text()
			.notNull()
			.references(() => oauthClient.clientId, { onDelete: 'cascade' }),
		sessionId: text().references(() => session.id, { onDelete: 'set null' }),
		userId: text().references(() => user.id, { onDelete: 'cascade' }),
		referenceId: text(),
		authorizationCodeId: text(),
		resources: text(),
		requestedUserInfoClaims: text(),
		refreshId: text().references(() => oauthRefreshToken.id, { onDelete: 'cascade' }),
		expiresAt: isoDate().notNull(),
		createdAt: isoDate().notNull(),
		revoked: isoDate(),
		confirmation: text(),
		scopes: text().notNull()
	},
	(table) => [
		index('oauthAccessToken_clientId_idx').on(table.clientId),
		index('oauthAccessToken_sessionId_idx').on(table.sessionId),
		index('oauthAccessToken_userId_idx').on(table.userId),
		index('oauthAccessToken_authorizationCodeId_idx').on(table.authorizationCodeId),
		index('oauthAccessToken_refreshId_idx').on(table.refreshId)
	]
);

export const oauthConsent = sqliteTable(
	'oauthConsent',
	{
		id: text().primaryKey().notNull(),
		clientId: text()
			.notNull()
			.references(() => oauthClient.clientId, { onDelete: 'cascade' }),
		userId: text().references(() => user.id, { onDelete: 'cascade' }),
		referenceId: text(),
		resources: text(),
		requestedUserInfoClaims: text(),
		scopes: text().notNull(),
		createdAt: isoDate().notNull(),
		updatedAt: isoDate().notNull()
	},
	(table) => [
		index('oauthConsent_clientId_idx').on(table.clientId),
		index('oauthConsent_userId_idx').on(table.userId)
	]
);

export const oauthClientAssertion = sqliteTable('oauthClientAssertion', {
	id: text().primaryKey().notNull(),
	expiresAt: isoDate().notNull()
});
