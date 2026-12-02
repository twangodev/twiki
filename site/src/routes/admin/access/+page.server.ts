import { githubUsername } from '$lib/github-user';
import { fail } from '@sveltejs/kit';
import { requireOwner, revokeAccess, saveGrant } from '$lib/server/access-admin';
import type { Actions, PageServerLoad } from './$types';
import { database } from '../../../../database';
import { courseAccess, siteAccess } from '../../../../database/schema';
import type { AuthEnv } from '../../../../worker/auth';
import { contentDescriptor, type AssetBinding } from '../../../../worker/content-runtime';
import { coursePackages } from '../../../../worker/course-packages';

async function catalog(env: AuthEnv & { ASSETS: AssetBinding }) {
	return coursePackages(env.ASSETS, env.ORIGIN, await contentDescriptor(env.ASSETS, env.ORIGIN));
}

function validId(id: unknown): id is string {
	return typeof id === 'string' && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id));
}

export const prerender = false;

export const load: PageServerLoad = async (event) => {
	const env = await requireOwner(event);
	const db = database(env.DB);
	const [[all, scoped], courses] = await Promise.all([
		db.batch([db.select().from(siteAccess), db.select().from(courseAccess)]),
		catalog(env)
	]);
	const grants = [...all.map((grant) => ({ ...grant, courses: null })), ...scoped].sort((a, b) =>
		a.githubLogin.localeCompare(b.githubLogin, undefined, { sensitivity: 'base' })
	);
	return {
		grants,
		ownerId: env.OWNER_GITHUB_ID,
		courses: Object.entries(courses)
			.map(([slug, { title }]) => ({ slug, title }))
			.sort((a, b) => b.slug.localeCompare(a.slug))
	};
};

export const actions: Actions = {
	add: async (event) => {
		const env = await requireOwner(event);
		const form = await event.request.formData();
		const id = form.get('githubId');
		const login = form.get('githubLogin');
		if (!validId(id) || typeof login !== 'string' || !githubUsername.test(login))
			return fail(400, { error: 'Resolve a valid GitHub account before adding access.' });
		if (id === env.OWNER_GITHUB_ID)
			return fail(400, { error: 'You already have permanent owner access.' });
		const mode = form.get('mode');
		if (mode !== 'all' && mode !== 'specific')
			return fail(400, { error: 'Choose an access level.' });
		let courses: string[] | null = null;
		if (mode === 'specific') {
			const selected = [...new Set(form.getAll('course'))];
			const available = await catalog(env);
			if (
				!selected.length ||
				!selected.every(
					(course): course is string =>
						typeof course === 'string' && Object.hasOwn(available, course)
				)
			)
				return fail(400, { error: 'Select at least one available course.' });
			courses = selected.sort();
		}
		await saveGrant(env, id, login, courses);
		return {
			message: courses
				? `@${login} can now sign in and read ${courses.length === 1 ? 'one course' : courses.length + ' courses'}.`
				: `@${login} can now sign in and read all courses.`
		};
	},
	revoke: async (event) => {
		const env = await requireOwner(event);
		const id = (await event.request.formData()).get('githubId');
		if (!validId(id)) return fail(400, { error: 'Invalid GitHub account ID.' });
		if (id === env.OWNER_GITHUB_ID) return fail(400, { error: 'Owner access cannot be revoked.' });
		await revokeAccess(env, id);
		return { message: 'Access revoked. Existing sessions have been signed out.' };
	}
};
