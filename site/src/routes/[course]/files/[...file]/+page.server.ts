import { requestContent } from '$lib/server/runtime-content';
import type { EntryGenerator } from './$types';

export const entries: EntryGenerator = async () => {
	if (import.meta.env.VITE_STATIC_EXPORT !== 'true') return [];
	const { fileCourses = [] } = await requestContent(undefined).manifest();
	return fileCourses.map((course) => ({ course, file: '' }));
};
