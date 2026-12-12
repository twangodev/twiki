import { expect, test, spyOn } from 'bun:test';
import { textExportUrl } from '../../src/lib/text-exports';

import * as fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { restoreTextExports, writeTextExports } from '../../tooling/lib/text-exports';
import { pruneOutputs } from '../../tooling/lib/output';

test('text extensions append to canonical note URLs', () => {
	expect(textExportUrl('course/lectures/lecture-01')).toBe('/course/lectures/lecture-01.md');
	expect(textExportUrl('course/lectures/lecture-01', 'txt')).toBe(
		'/course/lectures/lecture-01.txt'
	);
	expect(textExportUrl('course/exams/index')).toBe('/course/exams.md');
	expect(textExportUrl('course/README', 'txt')).toBe('/course/README.txt');
	expect(textExportUrl('course/a b')).toBe('/course/a%20b.md');
	expect(textExportUrl('index')).toBe('/index.md');
});

test('text exports reuse unchanged documents and repair edits, corruption and deletion', () => {
	const root = fs.mkdtempSync(path.join(tmpdir(), 'twiki-text-exports-'));
	const output = path.join(root, 'static');
	const documents = path.join(root, 'pages');
	const document = path.join(documents, 'note.json');
	const page = { slug: 'note', title: 'Original title' };
	const pages = [page, { slug: 'restricted', title: 'Restricted', locked: true }];
	const emit = () => writeTextExports(output, documents, pages, new Set(), true);
	try {
		fs.mkdirSync(documents);
		const originalBody = '## Section\n\n```md\n# Example\n```\n\n[[original]]';
		fs.writeFileSync(document, JSON.stringify({ ...page, markdown: originalBody, html: '' }));
		const written = emit();
		expect([...written].sort()).toEqual(['llms.txt', 'note.md', 'note.txt']);
		const markdown = path.join(output, 'note.md');
		const text = path.join(output, 'note.txt');
		const original = fs.readFileSync(markdown, 'utf8');
		expect(original).toStartWith('# Original title\n\nSource: ');
		expect(original).toEndWith(`${originalBody}\n`);
		expect(fs.readFileSync(text, 'utf8')).toBe(original);
		expect(fs.readFileSync(path.join(output, 'llms.txt'), 'utf8')).not.toContain('[Restricted]');
		const read = spyOn(fs, 'readFileSync');
		try {
			emit();
			expect(
				read.mock.calls.filter(([file]) => [document, markdown, text].includes(String(file)))
			).toHaveLength(0);
		} finally {
			read.mockRestore();
		}
		const stamp = fs.statSync(markdown);
		fs.writeFileSync(markdown, original.replace('original', 'modified'));
		fs.utimesSync(markdown, stamp.atime, stamp.mtime);
		fs.rmSync(text);
		emit();
		expect(fs.readFileSync(markdown, 'utf8')).toBe(original);
		expect(fs.readFileSync(text, 'utf8')).toBe(original);
		const sourceStamp = fs.statSync(document);
		const authoredBody = 'Authored title\n==============\n\n[[modified]]\n\n```md\n# Example';
		const license = {
			name: 'Creative Commons [BY]',
			url: 'https://example.org/license',
			attribution: 'Author *name* ~~alias~~',
			source: 'https://example.org/book(1)',
			changes: 'Preserved the literal $value$.'
		};
		fs.writeFileSync(
			document,
			JSON.stringify({ ...page, markdown: authoredBody, html: '', license })
		);
		fs.utimesSync(document, sourceStamp.atime, sourceStamp.mtime);
		emit();
		const updated = fs.readFileSync(text, 'utf8');
		expect(updated).toStartWith('Source: ');
		expect(updated).toEndWith(`${authoredBody}\n`);
		const parsed = unified().use(remarkParse).use(remarkGfm).use(remarkMath).parse(updated);
		expect(parsed.children[1]).toMatchObject({
			type: 'paragraph',
			children: [
				{
					type: 'link',
					url: license.source,
					children: [{ type: 'text', value: license.attribution }]
				},
				{ type: 'text', value: ' · ' },
				{ type: 'link', url: license.url, children: [{ type: 'text', value: license.name }] },
				{ type: 'text', value: ', unless otherwise noted.' }
			]
		});
		expect(parsed.children[2]).toMatchObject({
			type: 'paragraph',
			children: [{ type: 'text', value: license.changes }]
		});
		expect(parsed.children.at(-1)).toMatchObject({ type: 'code', value: '# Example' });
		expect(fs.readFileSync(markdown, 'utf8')).toBe(updated);
		expect(() => writeTextExports(output, documents, pages, new Set(['note.md']), true)).toThrow(
			'conflicts'
		);
		expect(() => writeTextExports(output, documents, [], new Set(['llms.txt']), true)).toThrow(
			'conflicts'
		);
		const locked = writeTextExports(
			output,
			documents,
			[{ ...page, locked: true }],
			new Set(),
			true
		);
		pruneOutputs(output, new Set([...locked].map((file) => path.join(output, file))));
		expect(fs.existsSync(markdown)).toBe(false);
		expect(fs.existsSync(text)).toBe(false);
		expect(fs.readFileSync(path.join(output, 'llms.txt'), 'utf8')).not.toContain(page.title);
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});

test('restored text exports reuse observed identities and reject later source or output edits', () => {
	const root = fs.mkdtempSync(path.join(tmpdir(), 'twiki-text-restore-'));
	const output = path.join(root, 'static');
	const documents = path.join(root, 'pages');
	const document = path.join(documents, 'note.json');
	const page = { slug: 'note', title: 'Original title' };
	const markdown = path.join(output, 'note.md');
	const text = path.join(output, 'note.txt');
	const emit = () => writeTextExports(output, documents, [page], new Set(), true);
	try {
		fs.mkdirSync(documents);
		fs.writeFileSync(document, JSON.stringify({ ...page, markdown: 'Original body' }));
		// Production writes leave no in-memory development copy state.
		writeTextExports(output, documents, [page]);
		const observations = new Map(
			[document, markdown, text].map((file) => [file, fs.statSync(file, { bigint: true })])
		);
		restoreTextExports(output, documents, [page], observations);
		const read = spyOn(fs, 'readFileSync');
		try {
			emit();
			expect(read.mock.calls.filter(([file]) => String(file) === document)).toHaveLength(0);
		} finally {
			read.mockRestore();
		}
		fs.writeFileSync(text, 'corrupt');
		restoreTextExports(output, documents, [page], observations);
		emit();
		expect(fs.readFileSync(text, 'utf8')).toBe(fs.readFileSync(markdown, 'utf8'));
		fs.writeFileSync(document, JSON.stringify({ ...page, markdown: 'Changed body' }));
		restoreTextExports(output, documents, [page], observations);
		emit();
		expect(fs.readFileSync(markdown, 'utf8')).toContain('Changed body');
		expect(fs.readFileSync(text, 'utf8')).toContain('Changed body');
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}
});
