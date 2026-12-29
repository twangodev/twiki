import { simplifySlug, slugTag } from './slug';
import type { CollectionEntry, CourseListing, NoteProperty, PageDoc } from '../../src/lib/types';
import type { ContentSummary } from './content-cache';

type Note = Pick<ContentSummary, 'slug' | 'frontmatter' | 'title'> & Pick<PageDoc, 'logo'>;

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

function text(value: unknown) {
	return typeof value === 'string' ? value.trim() || undefined : undefined;
}

function authoredDescription({ frontmatter }: Note) {
	return text(frontmatter.description);
}

function listingDetails(note: Note) {
	return { logo: note.logo, description: authoredDescription(note) };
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
				...listingDetails(note),
				date: lectureDate(date),
				tags: lectureTopics(note.frontmatter)
			}
		];
	});
	entries.sort((a, b) => a.number - b.number || a.slug.localeCompare(b.slug));
	return { kind: 'lectures', entries };
}

function collectionChildren(folder: string, catalog: Note[]) {
	const children = new Map<string, Note>();
	for (const note of catalog) {
		if (!note.slug.startsWith(folder)) continue;
		const [name, landing, deeper] = note.slug.slice(folder.length).split('/', 3);
		if (deeper) continue;
		if (!landing) {
			if (name !== 'index' && name !== 'README') children.set(name, note);
		} else if (landing === 'index' || (landing === 'README' && !children.has(name + '/'))) {
			children.set(name + '/', note);
		}
	}
	return children.values();
}

const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function numberedLabel(label: string, number?: string) {
	if (!number) return label;
	const words = label.split(/[\s#():]+/);
	const hasNumber = words.some(
		(word) =>
			word === number ||
			word === number + '.' ||
			word.startsWith(number + '–') ||
			word.startsWith(number + '—')
	);
	return hasNumber ? label : `${number} — ${label}`;
}

function collectionListing(
	folder: string,
	catalog: Note[],
	readable: ReadonlySet<string>
): CourseListing {
	const items = Array.from(collectionChildren(folder, catalog), (note) => {
		const slug = simplifySlug(note.slug);
		const visible = readable.has(note.slug);
		const fields: Record<string, unknown> = visible ? note.frontmatter : {};
		const order =
			typeof fields.order === 'number' && Number.isFinite(fields.order) ? fields.order : Infinity;
		const number =
			typeof fields.number === 'number' && Number.isFinite(fields.number)
				? String(fields.number)
				: text(fields.number);
		const entry: CollectionEntry = {
			slug,
			title: numberedLabel(text(fields.navTitle) ?? note.title, number),
			group: text(fields.group),
			...(visible && listingDetails(note))
		};
		return { order, number, entry };
	});
	items.sort(
		(a, b) =>
			a.order - b.order ||
			Number(!a.number) - Number(!b.number) ||
			natural.compare(a.number ?? '', b.number ?? '') ||
			natural.compare(a.entry.title, b.entry.title) ||
			a.entry.slug.localeCompare(b.entry.slug)
	);
	const groups = Map.groupBy(items, ({ entry }) => entry.group);
	return { kind: 'collection', entries: [...groups.values()].flat().map(({ entry }) => entry) };
}

export function courseListing(
	page: Note,
	catalog: Note[],
	readable: ReadonlySet<string>
): CourseListing | undefined {
	if (page.frontmatter.layout === 'collection' && /(^|\/)index$/.test(page.slug))
		return collectionListing(folderOf(page), catalog, readable);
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
		const entry = {
			slug: simplifySlug(slug),
			title,
			...(readable.has(slug) && listingDetails(note))
		};
		return [{ order, entry }];
	});
	sections.sort((a, b) => a.order - b.order || a.entry.slug.localeCompare(b.entry.slug));
	return {
		kind: 'sections',
		term: typeof term === 'string' ? term.trim() : undefined,
		entries: sections.map(({ entry }) => entry)
	};
}

export function noteDetails(
	page: Note,
	properties: NoteProperty[],
	folders: string[],
	inCollection = false
): Pick<PageDoc, 'recap' | 'sources' | 'properties' | 'catalog'> {
	const inCourse = folders.some((folder) => page.slug.startsWith(folder));
	const catalog = page.frontmatter.layout === 'catalog';
	const recap = inCourse && authoredDescription(page);
	const sources = inCourse && properties.find(({ name }) => name === 'sources');
	const other = properties.filter(({ name }) => {
		if (name === 'layout' && (inCourse || catalog || page.frontmatter.layout === 'collection'))
			return false;
		if (inCourse && (name === 'sources' || name === 'section')) return false;
		return !inCollection || !['order', 'number', 'group'].includes(name);
	});
	return {
		...(catalog && { catalog }),
		...(recap && { recap }),
		...(sources && { sources }),
		...(other.length && { properties: other })
	};
}
