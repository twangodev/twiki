import type { NoteProperty, NotePropertyValue } from '../../src/lib/types';
import { wikilinkRegex } from './ofm';

const reserved = new Set([
	'title',
	'logo',
	'navTitle',
	'navOrder',
	'description',
	'author',
	'tags',
	'tag',
	'aliases',
	'alias',
	'created',
	'modified',
	'lastmod',
	'updated',
	'last-modified',
	'published',
	'publishDate',
	'draft',
	'publish',
	'cssclasses',
	'cssclass'
]);

type ResolveWikilink = (target: string) => { href: string; isAsset?: boolean } | undefined;

function webUrl(value: string): string | undefined {
	if (/^https?:\/\/\S+$/i.test(value) && URL.canParse(value)) return value;
}

function propertyValue(value: unknown, resolveWikilink: ResolveWikilink): NotePropertyValue {
	if (typeof value === 'string') {
		const text = value.trim();
		const href = webUrl(text);
		if (href) return { kind: 'link', href, label: text };

		const match = text.matchAll(wikilinkRegex).next().value;
		if (match?.[0] === text && text.startsWith('[[')) {
			const file = match[1]?.trim() ?? '';
			const anchor = match[2]?.trim() ?? '';
			const label = match[3]?.replace(/^\\?\|/, '').trim() || file || anchor;
			const external = webUrl(file + anchor);
			const target = external ? { href: external } : resolveWikilink(file + anchor);
			if (target && label) {
				const { href, isAsset } = target;
				return { kind: 'link', href, label, ...(isAsset && { isAsset }) };
			}
		}

		return value;
	}

	if (value === null || typeof value === 'boolean') return value;
	if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
	if (Array.isArray(value))
		return {
			kind: 'list',
			values: value.map((item: unknown) => propertyValue(item, resolveWikilink))
		};
	if (typeof value === 'object')
		return { kind: 'map', entries: propertyEntries(Object.entries(value), resolveWikilink) };
	return String(value);
}

function propertyEntries(
	entries: [string, unknown][],
	resolveWikilink: ResolveWikilink
): NoteProperty[] {
	return entries.map(([name, value]) => ({ name, value: propertyValue(value, resolveWikilink) }));
}

export function noteProperties(
	frontmatter: Record<string, unknown>,
	resolveWikilink: ResolveWikilink
): NoteProperty[] {
	return propertyEntries(
		Object.entries(frontmatter).filter(([name]) => !reserved.has(name)),
		resolveWikilink
	);
}
