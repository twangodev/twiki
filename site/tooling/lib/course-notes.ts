import { simplifySlug } from './slug';
import type { CourseListing, NoteProperty, PageDoc } from '../../src/lib/types';
import type { ContentSummary } from './content-cache';

type Note = Pick<ContentSummary, 'slug' | 'frontmatter' | 'title'>;

function isCourseHome(note: Note) {
	return note.frontmatter.layout === 'course' && /(^|\/)(README|index)$/.test(note.slug);
}

function folderOf(note: Note) {
	return note.slug.slice(0, note.slug.lastIndexOf('/') + 1);
}

export function courseFolders(catalog: Note[]) {
	return catalog.filter(isCourseHome).map(folderOf);
}

export function courseListing(page: Note, catalog: Note[]): CourseListing | undefined {
	if (!isCourseHome(page)) return;
	const folder = folderOf(page);
	const { term } = page.frontmatter;
	const sections = catalog.flatMap(({ slug, title, frontmatter }) => {
		const order = frontmatter.section;
		if (
			slug === page.slug ||
			!slug.startsWith(folder) ||
			typeof order !== 'number' ||
			!Number.isFinite(order)
		)
			return [];
		return [{ slug, title, order }];
	});
	sections.sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
	return {
		kind: 'sections',
		term: typeof term === 'string' ? term.trim() : undefined,
		entries: sections.map(({ slug, title }) => ({ slug: simplifySlug(slug), title }))
	};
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
	const other = properties.filter(({ name }) => !['sources', 'layout', 'section'].includes(name));
	return {
		...(recap && { recap }),
		...(sources && { sources }),
		...(other.length && { properties: other })
	};
}
