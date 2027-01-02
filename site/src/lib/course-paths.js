export function encodedPath(path) {
	return '/' + path.split('/').map(encodeURIComponent).join('/');
}

export function contentRoutePaths(route) {
	const encoded = encodedPath(route);
	const display = encodeURI('/' + route);
	return encoded === display ? [encoded] : [encoded, display];
}

export function isCourseSegment(course) {
	return (
		typeof course === 'string' &&
		!!course &&
		course !== '.' &&
		course !== '..' &&
		!/[\\/%?#]/.test(course)
	);
}

export function courseRouteMatcher(course) {
	const roots = contentRoutePaths(course);
	return (route) =>
		typeof route === 'string' &&
		roots.some((root) => route === root || route.startsWith(root + '/'));
}

export function isFileBrowserPath(pathname) {
	return /^\/[^/]+\/files(?:\/|$)/.test(pathname);
}

const svelteKitEndpoint = /(?:\/__data\.json|\.html__data\.json|\/__route\.js)$/;

export function fileRoute(course, path = '') {
	const root = '/' + encodeURIComponent(course) + '/files';
	if (!path) return root;
	const filename = encodedPath(path).replace(svelteKitEndpoint, (suffix) =>
		suffix.replace('_', '%5F')
	);
	return root + filename;
}

export function fileIndexUrl(course) {
	return '/_files/index/' + encodeURIComponent(course) + '.json';
}
