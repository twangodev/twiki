import { simplifySlug, slugTag } from './slug';
import type { CollectionEntry, CourseListing, NoteProperty, PageDoc } from '../../src/lib/types';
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

function text(value: unknown) {
	return typeof value === 'string' ? value.trim() || undefined : undefined;
}

function authoredDescription({ frontmatter }: Note) {
	return text(frontmatter.description);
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

function includesNumber(label: string, number: string) {
	const at = label.indexOf(number);
	if (at < 0) return false;
	const before = label.slice(0, at);
	const after = label.slice(at + number.length);
	return (!before || /^\S+\s+$/.test(before)) && (!after || /^(?:[\s:—–)]|\.(?:\s|$))/.test(after));
}

function collectionListing(
	folder: string,
	catalog: Note[],
	readable: ReadonlySet<string>
): CourseListing {
	const items: { entry: CollectionEntry; order: number }[] = [];
	for (const note of collectionChildren(folder, catalog)) {
		const entry: CollectionEntry = { slug: simplifySlug(note.slug), title: note.title };
		if (!readable.has(note.slug)) {
			items.push({ entry, order: Infinity });
			continue;
		}
		const { number, navTitle, group, order } = note.frontmatter;
		entry.number =
			typeof number === 'number' && Number.isFinite(number) ? String(number) : text(number);
		const label = text(navTitle) ?? note.title;
		if (entry.number && !includesNumber(label, entry.number))
			entry.navTitle = `${entry.number} — ${label}`;
		else if (label !== note.title) entry.navTitle = label;
		entry.group = text(group);
		entry.description = authoredDescription(note);
		items.push({
			entry,
			order: typeof order === 'number' && Number.isFinite(order) ? order : Infinity
		});
	}
	items.sort(
		({ entry: a, order: left }, { entry: b, order: right }) =>
			left - right ||
			Number(!a.number) - Number(!b.number) ||
			natural.compare(a.number ?? '', b.number ?? '') ||
			natural.compare(a.navTitle ?? a.title, b.navTitle ?? b.title) ||
			a.slug.localeCompare(b.slug)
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
	folders: string[],
	inCollection = false
): Pick<PageDoc, 'recap' | 'sources' | 'properties' | 'catalog'> {
	const inCourse = folders.some((folder) => page.slug.startsWith(folder));
	const catalog = page.frontmatter.layout === 'catalog';
	const recap = inCourse && authoredDescription(page);
	const sources = inCourse && properties.find(({ name }) => name === 'sources');
	const other = properties.filter(({ name }) => {
		if (name === 'navTitle' || name === 'navOrder') return false;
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
