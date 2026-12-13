import { simplifySlug, slugTag } from './slug';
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

function authoredDescription({ frontmatter }: Note) {
	const { description } = frontmatter;
	return typeof description === 'string' ? description.trim() || undefined : undefined;
}

function lectureDate(value: unknown) {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
	const date = new Date(value);
	if (Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)) return value;
}

function lectureTopics({ tags, title }: Note['frontmatter']) {
	if (!Array.isArray(tags)) return;
	const excluded = new Set(['lecture', slugTag(title).toLowerCase()]);
	const topics = new Set(
		tags.map(slugTag).filter((tag) => tag && !excluded.has(tag.toLowerCase()))
	);
	return topics.size ? [...topics] : undefined;
}

function lectureListing(
	folder: string,
	catalog: Note[],
	readable: ReadonlySet<string>
): CourseListing {
	const entries = catalog.flatMap((note) => {
		const number = lectureNumber(note.frontmatter);
		if (number === undefined || folderOf(note) !== folder) return [];
		const { title, date } = note.frontmatter;
		const entry = { number, slug: simplifySlug(note.slug), title };
		if (!readable.has(note.slug)) return [entry];
		return [
			{
				...entry,
				description: authoredDescription(note),
				date: lectureDate(date),
				tags: lectureTopics(note.frontmatter)
			}
		];
	});
	entries.sort((a, b) => a.number - b.number || a.slug.localeCompare(b.slug));
	return { kind: 'lectures', entries };
}

export function courseListing(
	page: Note,
	catalog: Note[],
	readable: ReadonlySet<string>
): CourseListing | undefined {
	if (page.frontmatter.layout === 'lectures' && /(^|\/)index$/.test(page.slug))
		return lectureListing(folderOf(page), catalog, readable);
	if (!isCourseHome(page)) return;
	const folder = folderOf(page);
	const { term } = page.frontmatter;
	const sections = catalog.flatMap((note) => {
		const { slug, title, frontmatter } = note;
		const order = frontmatter.section;
		if (
			slug === page.slug ||
			!slug.startsWith(folder) ||
			typeof order !== 'number' ||
			!Number.isFinite(order)
		)
			return [];
		const description = readable.has(slug) ? authoredDescription(note) : undefined;
		return [{ slug: simplifySlug(slug), title, order, description }];
	});
	sections.sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
	return {
		kind: 'sections',
		term: typeof term === 'string' ? term.trim() : undefined,
		entries: sections.map(({ slug, title, description }) => ({ slug, title, description }))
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

	const recap = authoredDescription(page);
	const sources = properties.find(({ name }) => name === 'sources');
	const other = properties.filter(({ name }) => !['sources', 'layout', 'section'].includes(name));
	return {
		...(recap && { recap }),
		...(sources && { sources }),
		...(other.length && { properties: other })
	};
}
