import { z } from 'zod';

const courseGroupSchema = z
	.strictObject({
		label: z.string().trim().min(1).describe('Heading shown above matching courses.'),
		courses: z.array(z.string().min(1)).optional().describe('Exact top-level course folder names.'),
		match: z
			.string()
			.min(1)
			.refine((pattern) => {
				try {
					new RegExp(pattern);
					return true;
				} catch {
					return false;
				}
			}, 'Must be a valid regular expression')
			.optional()
			.describe('Regular expression matched against course folder names.')
	})
	.refine(
		(group) => !!group.courses?.length || !!group.match,
		'A group needs courses or a match pattern'
	);

const groupingSchema = z.strictObject({
	mode: z
		.enum(['semester', 'patterns', 'none'])
		.default('semester')
		.describe('Semester grouping, ordered custom groups, or a flat course list.'),
	groups: z
		.array(courseGroupSchema)
		.default([])
		.describe('Custom groups in display order. The first matching group wins.'),
	fallback: z
		.string()
		.trim()
		.min(1)
		.default('Other')
		.describe('Heading for courses that do not match a group.')
});

export const navigationSchema = z.strictObject({
	mode: z
		.enum(['courses', 'sections'])
		.default('courses')
		.describe('Course navigation or general documentation sections.'),
	pager: z
		.enum(['site', 'course'])
		.default('site')
		.describe('Limit Previous and Next to one course or traverse the whole site.'),
	order: z
		.enum(['natural', 'index'])
		.default('natural')
		.describe('Sort the sidebar and pager naturally or follow generated indexes.'),
	grouping: groupingSchema
		.default(groupingSchema.parse({}))
		.describe('Course grouping independent of folder organization.'),
	workspace: z.string().default('Workspace').describe('Navigation switcher caption.'),
	browse: z.string().default('Browse courses').describe('Navigation switcher label.'),
	find: z.string().default('Find a course').describe('Section search label.'),
	home: z.string().default('Workspace home').describe('Link to the vault home.'),
	all: z.string().default('All courses').describe('Unfiltered search label.')
});
const authorSchema = z.strictObject({
	name: z.string().default('').describe('Name to show when a note has no author.'),
	url: z.string().default('').describe('Link for the site author.'),
	github: z
		.string()
		.default('')
		.describe('GitHub username. Use site.repository for the sidebar link.'),
	email: z.string().default('').describe('Public contact address for the site author.')
});
export const repositoryUrlSchema = z
	.string()
	.regex(
		/^https:\/\/github\.com\/[A-Za-z0-9-]+\/(?!\.{1,2}\/?$)[A-Za-z0-9_.-]+\/?$/,
		'Must be an HTTPS GitHub repository URL'
	);
export const siteSchema = z.strictObject({
	favicon: z
		.string()
		.min(1)
		.optional()
		.describe(
			'Path to a custom ICO favicon, relative to the project root. Omit to use the Twiki favicon.'
		),
	name: z.string().default('twiki').describe('Site name shown in navigation.'),
	title: z.string().default('twiki').describe('Default page title.'),
	url: z
		.url({ protocol: /^https?$/ })
		.default('http://localhost:5173')
		.describe('Canonical HTTP or HTTPS origin.'),
	repository: repositoryUrlSchema
		.nullable()
		.optional()
		.describe(
			'HTTPS GitHub repository URL for the sidebar. Omit to detect it from the Git origin at build time. Set to null to hide the icon.'
		),
	description: z
		.string()
		.default('Notes, ideas, and reference material.')
		.describe('Default site description.'),
	author: authorSchema.default(authorSchema.parse({})).describe('Author attribution and links.'),
	locale: z.string().default('en_US').describe('Open Graph locale.'),
	language: z.string().default('en').describe('HTML language.'),
	navigation: navigationSchema
		.default(navigationSchema.parse({}))
		.describe('Navigation terminology and grouping.')
});
export const siteDefaults = siteSchema.parse({});

const httpsOriginAndPath = /^https:\/\/[^@/?#]+(?:\/[^?#]*)?$/i;
const analyticsSchema = z.strictObject({
	siteId: z.string().regex(/^\d+$/).describe('Numeric Rybbit site ID as a string.'),
	endpoint: z
		.url()
		.regex(httpsOriginAndPath, 'Use an HTTPS URL without credentials, a query, or a fragment')
		.meta({ format: 'uri' })
		.describe('Public HTTPS URL of the Rybbit API on a separate origin, including the /api path.'),
	scriptUrl: z.string().optional().describe('The bundled analytics client ignores this field.')
});
export type AnalyticsConfig = z.infer<typeof analyticsSchema>;

function legacyAnalyticsOverride(vars: unknown) {
	if (!vars || typeof vars !== 'object') return;
	return ['DISABLE_ANALYTICS', 'ANALYTICS_SITE_ID', 'ANALYTICS_ENDPOINT'].find((name) =>
		Object.hasOwn(vars, name)
	);
}

export const projectSchema = z
	.object({
		$schema: z
			.string()
			.optional()
			.describe('Optional JSON Schema URL or local path for editor completion.'),
		version: z.literal(1).describe('Configuration format version.'),
		contentDir: z
			.string()
			.min(1)
			.optional()
			.describe(
				'Content directory relative to the vault root. Explicit CLI projects default to the current directory.'
			),
		discovery: z
			.enum(['filesystem', 'git'])
			.optional()
			.describe('The CLI reads the filesystem by default. Legacy workspaces use Git by default.'),
		publication: z
			.enum(['private', 'public', 'policies'])
			.optional()
			.describe(
				'Publication mode. Explicit CLI projects default to private. Static export requires public.'
			),
		showLockedOutlines: z
			.boolean()
			.default(true)
			.describe('Include private note outlines and filenames in the public edition.'),
		site: siteSchema
			.partial()
			.extend({
				author: authorSchema.partial().optional().describe('Author details for the site.'),
				navigation: navigationSchema.partial().optional().describe('Labels, order, and grouping.')
			})
			.optional()
			.describe('Branding, canonical URL, author and navigation settings.'),
		cloudflare: z
			.record(z.string(), z.unknown())
			.optional()
			.describe(
				'Wrangler resource settings. Twiki supplies generated main and assets paths. Never put credentials here.'
			),
		analytics: analyticsSchema
			.optional()
			.describe(
				'Send analytics directly to Rybbit on the configured site origin. Disabled when omitted.'
			)
	})
	.passthrough()
	.superRefine(({ analytics, site, cloudflare }, context) => {
		if (!analytics) return;
		const siteOrigin = URL.parse(site?.url ?? siteDefaults.url)?.origin;
		if (URL.parse(analytics.endpoint)?.origin === siteOrigin)
			context.addIssue({
				code: 'custom',
				path: ['analytics', 'endpoint'],
				message: 'Use a separate origin for Rybbit so the browser omits site credentials.'
			});
		const override = legacyAnalyticsOverride(cloudflare?.vars);
		if (override)
			context.addIssue({
				code: 'custom',
				path: ['cloudflare', 'vars', override],
				message:
					'Remove this Worker variable. Configure Rybbit in analytics or omit analytics to disable tracking.'
			});
	});
export type ProjectConfig = z.infer<typeof projectSchema>;
export type SiteMetadata = z.infer<typeof siteSchema>;
export type NavigationSettings = z.infer<typeof navigationSchema>;
export const projectJSONSchema = () =>
	z.toJSONSchema(projectSchema, { io: 'input', target: 'draft-07' });
