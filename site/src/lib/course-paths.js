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
	const root = '/' + encodeURIComponent(course);
	return (route) => typeof route === 'string' && (route === root || route.startsWith(root + '/'));
}

export function fileRoute(course, path = '') {
	const root = '/' + encodeURIComponent(course) + '/files';
	return path ? root + '/' + path.split('/').map(encodeURIComponent).join('/') : root;
}

export function fileIndexUrl(course) {
	return '/_files/index/' + encodeURIComponent(course) + '.json';
}
