import type { NoteProperty, PageDoc } from '../../src/lib/types';
import type { ContentSummary } from './content-cache';

type Note = Pick<ContentSummary, 'slug' | 'frontmatter'>;

export function courseFolders(catalog: Note[]) {
	return catalog
		.filter(
			(note) => note.frontmatter.layout === 'course' && /(^|\/)(README|index)$/.test(note.slug)
		)
		.map((note) => note.slug.slice(0, note.slug.lastIndexOf('/') + 1));
}

export function noteDetails(
	page: Note,
	properties: NoteProperty[],
	folders: string[]
): Pick<PageDoc, 'recap' | 'sources' | 'properties'> {
	if (!folders.some((folder) => page.slug.startsWith(folder))) {
		return properties.length ? { properties } : {};
	}

	const { description } = page.frontmatter;
	const recap = typeof description === 'string' ? description.trim() : '';
	const sources = properties.find(({ name }) => name === 'sources');
	const other = properties.filter(({ name }) => name !== 'sources' && name !== 'layout');
	return {
		...(recap && { recap }),
		...(sources && { sources }),
		...(other.length && { properties: other })
	};
}
