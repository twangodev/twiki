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

function lectureNumber({ type, number }: Record<string, unknown>) {
	if (
		type === 'lecture' &&
		typeof number === 'number' &&
		Number.isSafeInteger(number) &&
		number >= 0
	)
		return number;
}

export function displayTitle(title: string, frontmatter: Record<string, unknown>) {
	const number = lectureNumber(frontmatter);
	return number === undefined ? title : `Lecture ${number}: ${title}`;
}

function lectureListing(folder: string, catalog: Note[]): CourseListing {
	const entries = catalog.flatMap((note) => {
		const number = lectureNumber(note.frontmatter);
		if (number === undefined || folderOf(note) !== folder) return [];
		return [{ number, slug: simplifySlug(note.slug), title: note.frontmatter.title }];
	});
	entries.sort((a, b) => a.number - b.number || a.slug.localeCompare(b.slug));
	return { kind: 'lectures', entries };
}

export function courseListing(page: Note, catalog: Note[]): CourseListing | undefined {
	if (page.frontmatter.layout === 'lectures' && /(^|\/)index$/.test(page.slug))
		return lectureListing(folderOf(page), catalog);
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
