import type { Handle } from '@sveltejs/kit';

const fileBrowserNotice = '<noscript><p>Enable JavaScript to use the file browser.</p></noscript>';

export const handle: Handle = ({ event, resolve }) => {
	if (event.route.id !== '/[course]/files/[...file]') return resolve(event);
	const nestedStaticFile = import.meta.env?.VITE_STATIC_EXPORT === 'true' && event.params.file;
	if (nestedStaticFile) return new Response(null, { status: 204 });
	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace('</body>', `${fileBrowserNotice}</body>`)
	});
};
