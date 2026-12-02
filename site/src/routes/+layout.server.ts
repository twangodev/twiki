import type { LayoutServerLoad } from './$types';
import { dev } from '$app/environment';
import { courseSearchPath } from '../../worker/course-packages';
import { requestContent } from '$lib/server/runtime-content';

export const load: LayoutServerLoad = async ({ platform, url }) => {
	// Dev content updates invalidate all data. Production navigation must still
	// refresh independently published content without rebuilding the application.
	if (!dev) void url.pathname;
	const content = requestContent(platform);
	const [nav, fileIcons] = await Promise.all([content.nav(), content.icons()]);
	const scope = content.context.scope;
	const courses = Object.keys(scope?.courses ?? {});
	return {
		nav,
		fileIcons,
		edition: scope ? 'scoped' : content.context.edition,
		scopeKey: scope ? JSON.stringify(courses) : '',
		searchIndexes: courses.filter((course) => scope?.courses[course].search).map(courseSearchPath),
		contentVersion: [content.context.snapshot, content.context.applicationVersion, scope?.full]
			.filter(Boolean)
			.join(':')
	};
};
