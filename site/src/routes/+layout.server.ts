import type { LayoutServerLoad } from './$types';
import { courseSearchPath } from '../../worker/course-packages';
import { mcpEnabled, mcpPath } from '../../worker/mcp-config';
import { site } from '$lib/config';
import { navigationForRoute } from '$lib/server/navigation';
import { requestContent } from '$lib/server/runtime-content';

export const load: LayoutServerLoad = async ({ platform, url }) => {
	const content = requestContent(platform);
	const navigation = navigationForRoute(await content.nav(), url.pathname, site.navigation);
	const scope = content.context.scope;
	const courses = Object.keys(scope?.courses ?? {});
	const edition = scope ? 'scoped' : content.context.edition;
	const env = platform?.env;
	const signedIn = !!env?.WISCONSIN_CONTENT_CONTEXT && edition !== 'public';
	return {
		navigation,
		edition,
		mcpUrl: signedIn && mcpEnabled(env) && env.DB ? env.ORIGIN + mcpPath : undefined,
		scopeKey: scope ? JSON.stringify(courses) : '',
		searchIndexes: courses.filter((course) => scope?.courses[course].search).map(courseSearchPath),
		contentVersion: [content.context.snapshot, content.context.applicationVersion, scope?.full]
			.filter(Boolean)
			.join(':')
	};
};
