import type { NoteProperty, NotePropertyValue } from '../../src/lib/types';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { remarkWikiLinks, wikiAlias, prepareWikiLinks } from '../../src/lib/wikilink.ts';

const propertyParser = unified().use(remarkParse).use(remarkWikiLinks);

function parseWikiLinkLiteral(text: string) {
	if (!text.startsWith('[[') || !text.endsWith(']]')) return;
	const { children } = propertyParser.parse(prepareWikiLinks(text));
	const [paragraph] = children;
	if (children.length !== 1 || paragraph.type !== 'paragraph') return;
	const [link] = paragraph.children;
	if (paragraph.children.length === 1 && link.type === 'wikiLink') return link;
}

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

		const wiki = parseWikiLinkLiteral(text);
		if (wiki) {
			const destination = wiki.data.path;
			const label = wikiAlias(wiki) || destination.split('#', 1)[0] || destination;
			const external = webUrl(destination);
			const target = external ? { href: external } : resolveWikilink(destination);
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
