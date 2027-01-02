import { contentHash, readCheckedPayload, writeCheckedPayload } from './content-cache';
import { copyChanged, restoreCopy, writeChanged } from './output';
import { readFileSync, type BigIntStats } from 'node:fs';
import path from 'node:path';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import type { ManifestPage, PageDoc } from '../../src/lib/types';
import { site } from '../../src/lib/config';
import { markdownLicenseNotice } from '../../src/lib/content-license';
import { textExportUrl } from '../../src/lib/text-exports';

const markdownParser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

function parseTitleHeading(markdown: string) {
	return markdownParser
		.parse(markdown)
		.children.some((node) => node.type === 'heading' && node.depth === 1);
}

interface HeadingCache {
	directory: string;
	parser: string;
}

function cachedTextExports({ directory, parser }: HeadingCache) {
	const edition = process.env.VITE_PUBLIC_EDITION === 'true' ? 'public' : 'full';
	const file = `text-headings-current-${edition}.json`;
	const saved = readCheckedPayload(directory, file);
	const previous = saved?.schema === 1 && saved.parser === parser ? saved.headings : undefined;
	const headings: Record<string, boolean> = {};
	function hasTitleHeading(markdown: string) {
		const key = contentHash(markdown);
		const cached = previous?.[key];
		return (headings[key] ??= typeof cached === 'boolean' ? cached : parseTitleHeading(markdown));
	}
	return {
		read: (source: string) => textExportBytes(source, hasTitleHeading),
		save: () => writeCheckedPayload(directory, file, { schema: 1, parser, headings })
	};
}

/** Transform a generated document only when its source or exported output changes. */
function textExportBytes(file: string, hasTitleHeading = parseTitleHeading) {
	const page = JSON.parse(readFileSync(file, 'utf8')) as PageDoc;
	if (page.locked || page.markdown === undefined) return;
	const route = page.slug === 'index' ? '' : page.slug.replace(/\/index$/, '');
	const source = `${site.url}/${route.split('/').map(encodeURIComponent).join('/')}`;
	const title = hasTitleHeading(page.markdown) ? '' : `# ${page.title}\n\n`;
	const provenance = [`${title}Source: ${source}`, markdownLicenseNotice(page.license)]
		.filter(Boolean)
		.join('\n\n');
	const text = `${provenance}\n\n${page.markdown.trim()}\n`;
	if (Buffer.byteLength(text) > 25 * 1024 * 1024)
		throw new Error(`Text export exceeds deployment size limit: ${page.slug}`);
	return Buffer.from(text);
}

function exportFile(directory: string, slug: string, format: 'md' | 'txt') {
	return path.join(directory, decodeURIComponent(textExportUrl(slug, format)).slice(1));
}

/** Seed only identities observed by the validated saved-output snapshot. */
export function restoreTextExports(
	directory: string,
	pageDirectory: string,
	pages: Pick<ManifestPage, 'slug' | 'locked'>[],
	outputs: ReadonlyMap<string, Readonly<BigIntStats>>
) {
	for (const page of pages) {
		if (page.locked) continue;
		const source = path.join(pageDirectory, `${page.slug}.json`);
		const input = outputs.get(source);
		if (!input) continue;
		for (const format of ['md', 'txt'] as const) {
			const file = exportFile(directory, page.slug, format);
			const output = outputs.get(file);
			if (output) restoreCopy(source, file, input, output, textExportBytes);
		}
	}
}

/**
 * Called separately for each edition; locked outlines never become text exports.
 * A changed-page selection requires independent verification of untouched outputs.
 */
export function writeTextExports(
	directory: string,
	pageDirectory: string,
	pages: Pick<ManifestPage, 'slug' | 'title' | 'locked'>[],
	assets = new Set<string>(),
	development = false,
	changedPages?: ReadonlySet<string>,
	headingCache?: HeadingCache
) {
	const cache =
		headingCache && !development && !changedPages ? cachedTextExports(headingCache) : undefined;
	const written = new Set<string>();
	const index = [
		`# ${site.title}`,
		'',
		`> ${site.description}`,
		'',
		'Notes are available as UTF-8 Markdown (.md) and plain-text Markdown (.txt).',
		'Obsidian wikilinks and LaTeX math are preserved. Restricted notes require site access.',
		'',
		'## Notes',
		''
	];
	for (const page of [...pages].sort((a, b) => a.slug.localeCompare(b.slug))) {
		if (page.locked) continue;
		const destinations: string[] = [];
		for (const format of ['md', 'txt'] as const) {
			const file = exportFile(directory, page.slug, format);
			if (
				assets.has(path.relative(directory, file)) ||
				written.has(path.relative(directory, file)) ||
				path.relative(directory, file) === 'llms.txt'
			)
				throw new Error(`Text export conflicts with an existing asset: ${page.slug}.${format}`);
			destinations.push(file);
			written.add(path.relative(directory, file));
		}
		const source = path.join(pageDirectory, `${page.slug}.json`);
		if (
			(!changedPages || changedPages.has(source)) &&
			copyChanged(source, destinations, development, cache?.read ?? textExportBytes) === undefined
		)
			throw new Error(`Missing Markdown for text export: ${page.slug}`);
		const title = page.title.replace(/[\r\n]/g, ' ').replace(/[\\[\]]/g, '\\$&');
		index.push(`- [${title}](${site.url}${textExportUrl(page.slug)})`);
	}
	if (assets.has('llms.txt')) throw new Error('Text export conflicts with llms.txt');
	writeChanged(path.join(directory, 'llms.txt'), index.join('\n') + '\n');
	written.add('llms.txt');
	cache?.save();
	return written;
}
