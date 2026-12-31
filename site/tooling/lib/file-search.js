import { fileRoute } from '../../src/lib/course-paths.js';

/** File names remain searchable without generating an HTML page for each path.
 * @param {{ course: string; file: string }} entry
 */
export function fileSearchRecord({ course, file }) {
	return {
		url: fileRoute(course, file),
		content: `${course} ${file}`,
		language: 'en',
		meta: { title: file.split('/').at(-1) || course },
		filters: { course: [course] }
	};
}
