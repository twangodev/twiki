import { expect, test, spyOn } from 'bun:test';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import fsDefault from 'node:fs';
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createContentModel } from '../../src/lib/server/content-model';
import type { ContentManifest } from '../../src/lib/types';
import { compileContent } from '../../tooling/compiler';
import { createLogoWarningReporter } from '../../tooling/lib/logo-warnings';
import { noteSearchInput } from '../../tooling/lib/search-inputs.js';

function fixture() {
	const root = mkdtempSync(path.join(tmpdir(), 'wisconsin-incremental-'));
	const course = path.join(root, 'content/course');
	const site = path.join(root, 'site');
	mkdirSync(course, { recursive: true });
	mkdirSync(site);
	const git = (directory: string, ...args: string[]) =>
		execFileSync(
			'git',
			[
				'-C',
				directory,
				'-c',
				'commit.gpgsign=false',
				'-c',
				'user.name=Fixture',
				'-c',
				'user.email=fixture@example.test',
				...args
			],
			{ stdio: 'pipe' }
		);
	git(root, 'init');
	git(course, 'init');
	writeFileSync(path.join(root, '.gitmodules'), '[submodule "course"]\npath = content/course\n');
	const write = (relative: string, bytes: string) => {
		const file = path.join(course, relative);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, bytes);
	};
	write('README.md', '# Course\n\n[[source]] [[target]]\n');
	write('source.md', '# Source\n\n[[target]]\n');
	write('target.md', '# Target\n\n## Details\n\nTarget content.\n');
	write('unrelated.md', '# Unrelated\n\nUnchanged content.\n');
	write('publish.yaml', 'include:\n  - "**"\n');
	git(course, 'add', '.');
	git(course, 'commit', '-m', 'Fixture');
	git(root, 'add', '.gitmodules');
	git(root, 'commit', '-m', 'Fixture course registration');
	const run = async (
		incremental = true,
		publicEdition = false,
		destination = site,
		development = false
	) => {
		const logs: string[] = [];
		const log = spyOn(console, 'log').mockImplementation((value) => logs.push(String(value)));
		try {
			await compileContent({
				siteDir: destination,
				repoRoot: root,
				publicEdition,
				incremental,
				development
			});
		} finally {
			log.mockRestore();
		}
		return logs.join('\n');
	};
	const pages = (directory = site) => {
		const base = path.join(directory, 'build/generated/pages');
		return Object.fromEntries(
			readdirSync(base, { recursive: true, withFileTypes: true })
				.filter((entry) => entry.isFile())
				.map((entry) => {
					const file = path.join(entry.parentPath, entry.name);
					return [path.relative(base, file), readFileSync(file, 'utf8')];
				})
		);
	};
	const manifest = (directory = site): ContentManifest =>
		JSON.parse(readFileSync(path.join(directory, 'build/generated/content-manifest.json'), 'utf8'));
	const reference = async (publicEdition = false) => {
		const destination = path.join(root, 'reference');
		mkdirSync(destination, { recursive: true });
		await run(false, publicEdition, destination);
		expect(pages()).toEqual(pages(destination));
	};
	return {
		root,
		course,
		site,
		git,
		write,
		run,
		pages,
		manifest,
		reference,
		cleanup: () => rmSync(root, { recursive: true, force: true })
	};
}

test('a corrupted parsed tree is reparsed when an unchanged note needs resolution again', async () => {
	const f = fixture();
	try {
		const options = {
			siteDir: f.site,
			repoRoot: f.root,
			publicEdition: false,
			development: true
		};
		f.write('source.md', '# Source\n\n![[target]]\n');
		const first = await compileContent(options);
		const key = first.index.pages['course/source.md'].parseKey;
		const file = path.join(f.site, 'build/generated/cache/stage1', key.slice(0, 2), key + '.json');
		const stored = JSON.parse(readFileSync(file, 'utf8'));
		const { page } = stored.note;
		page.tree = { type: 'root', children: [{ type: 'text', value: 'CORRUPTED_PARSE_BODY' }] };
		writeFileSync(file, JSON.stringify(stored));
		f.write('target.md', '---\ntags: [context-change]\n---\n# Target\n\nTarget content.\n');
		await compileContent({
			...options,
			previous: first,
			changedInputs: new Set([path.join(f.course, 'target.md')])
		});
		expect(readFileSync(file, 'utf8')).not.toContain('CORRUPTED_PARSE_BODY');
		expect(JSON.parse(f.pages()['course/source.json']).html).not.toContain('CORRUPTED_PARSE_BODY');
		await f.reference();
	} finally {
		f.cleanup();
	}
});

test('validated compiler metadata avoids disk index reads, stays immutable and repairs cached products', async () => {
	const f = fixture();
	const options = { siteDir: f.site, repoRoot: f.root, publicEdition: false, development: true };
	try {
		const first = await compileContent(options);
		const originalIndex = JSON.stringify(first.index);
		const indexFile = path.join(f.site, 'build/generated/cache/content-current-full.json');
		const cache = path.dirname(indexFile);
		writeFileSync(indexFile, 'broken persisted index');
		f.write('source.md', '# Changed source\n\n[[target]]\n');
		const reading = spyOn(fs, 'readFileSync');
		let next;
		try {
			next = await compileContent({
				...options,
				previous: first,
				changedInputs: new Set([path.join(f.course, 'source.md')])
			});
			expect(reading.mock.calls.filter(([file]) => file === indexFile)).toHaveLength(0);
		} finally {
			reading.mockRestore();
		}
		expect(JSON.stringify(first.index)).toBe(originalIndex);
		expect(next.manifest.pages['course/source'].title).toBe('Changed source');
		const beforeSource = first.discovery.files.find((file) => file.rel === 'course/source.md')!;
		const afterSource = next.discovery.files.find((file) => file.rel === 'course/source.md')!;
		expect(afterSource.stat.size).toBe(
			BigInt(Buffer.byteLength('# Changed source\n\n[[target]]\n'))
		);
		expect(afterSource.stat.size).not.toBe(beforeSource.stat.size);

		expect(next.index.pages['course/unrelated.md'].summary).toBe(
			first.index.pages['course/unrelated.md'].summary
		);
		expect(JSON.parse(readFileSync(indexFile, 'utf8')).renderer).toBe(next.index.renderer);
		expect(Object.hasOwn(next.index.pages['course/source.md'].summary, 'tree')).toBe(false);
		expect(Object.hasOwn(next.index.pages['course/source.md'].summary, 'markdown')).toBe(false);
		const body = next.index.pages['course/target.md'].body!;
		writeFileSync(path.join(cache, body), 'broken resolved body');
		rmSync(path.join(f.site, 'build/generated/pages/course/target.json'));
		const repaired = await compileContent({ ...options, previous: next });
		expect(JSON.parse(f.pages()['course/target.json']).html).toContain('Target content');
		expect(readFileSync(path.join(cache, body), 'utf8')).not.toBe('broken resolved body');
		expect(repaired.manifest.generatedAt).toBe(next.manifest.generatedAt);
		// Production still reads and validates the on-disk index independently.
		const fresh = spyOn(fs, 'readFileSync');
		try {
			await compileContent({ ...options, previous: repaired, development: false });
			expect(fresh.mock.calls.some(([file]) => file === indexFile)).toBe(true);
		} finally {
			fresh.mockRestore();
		}
	} finally {
		f.cleanup();
	}
}, 20_000);

test('dev graph versions track graph dependencies rather than ordinary body metadata', async () => {
	const f = fixture();
	const options = { siteDir: f.site, repoRoot: f.root, publicEdition: false, development: true };
	const versionFile = path.join(f.site, 'src/lib/generated/graph-version.json');
	const version = () => readFileSync(versionFile, 'utf8');
	try {
		let previous = await compileContent(options);
		const initial = version();
		f.write('source.md', '# Source\n\nA longer body with the same links.\n\n[[target]]\n');
		previous = await compileContent({ ...options, previous });
		expect(version()).toBe(initial);
		f.write('source.md', '# New title\n\n[[target]]\n');
		previous = await compileContent({ ...options, previous });
		const renamed = version();
		expect(renamed).not.toBe(initial);
		f.write('source.md', '# New title\n\n[[unrelated]]\n');
		previous = await compileContent({ ...options, previous });
		const relinked = version();
		expect(relinked).not.toBe(renamed);
		rmSync(versionFile);
		await compileContent({ ...options, previous });
		expect(version()).toBe(relinked);
	} finally {
		f.cleanup();
	}
}, 20_000);

test('code, math, and diagram edits load only needed grammars and reuse the dev highlighter', () => {
	const f = fixture();
	try {
		const output = execFileSync(
			'bun',
			[
				'-e',
				`
import { strict as assert } from 'node:assert';
import { spyOn } from 'bun:test';
import * as fs from 'node:fs';
import path from 'node:path';
import * as shiki from ${JSON.stringify(import.meta.resolve('shiki'))};
import { compileContent } from ${JSON.stringify(path.resolve(import.meta.dirname, '../../tooling/compiler.ts'))};
const create = shiki.createHighlighter;
let calls = 0;
const instances = [];
spyOn(shiki, 'createHighlighter').mockImplementation((...args) => { calls++; const result = create(...args); void result.then(hl => instances.push(hl)); return result; });
const options = { siteDir: ${JSON.stringify(f.site)}, repoRoot: ${JSON.stringify(f.root)}, development: true };
await compileContent(options);
assert.equal(calls, 0);
const fence = String.fromCharCode(96).repeat(3);
const source = ${JSON.stringify(path.join(f.course, 'source.md'))};
fs.writeFileSync(source, '# Source\\n\\n$$x^2$$\\n\\n' + fence + 'mermaid\\ngraph TD\\nA-->B\\n' + fence + '\\n');
await compileContent(options);
assert.equal(calls, 0);
for (let i = 1; i <= 2; i++) {
  fs.writeFileSync(${JSON.stringify(path.join(f.course, 'source.md'))}, '# Source\\n\\n\`\`\`js\\nconsole.log(' + i + ');\\n\`\`\`\\n');
  await compileContent(options);
  assert.equal(calls, 1);
  const page = JSON.parse(fs.readFileSync(path.join(options.siteDir, 'build/generated/pages/course/source.json'), 'utf8'));
  assert(page.html.includes('shiki'));
  assert(page.html.includes(String(i)));
  assert(!instances[0].getLoadedLanguages().includes('r'));
}
fs.writeFileSync(source, '# Source\\n\\n' + fence + 'r\\nmean(c(1, 2))\\n' + fence + '\\n');
await compileContent(options);
assert.equal(calls, 1);
assert(instances[0].getLoadedLanguages().includes('r'));
assert(!instances[0].getLoadedLanguages().includes('java'));
fs.writeFileSync(source, '# Source\\n\\n' + fence + 'cpp-macro\\n#define ANSWER 42\\n' + fence + '\\n');
await compileContent(options);
assert(!fs.readFileSync(path.join(options.siteDir, 'build/generated/warnings.txt'), 'utf8').includes('shiki: unknown languages'));
fs.writeFileSync(source, '# Source\\n\\n' + fence + 'twiki-unrecognized\\nplain code\\n' + fence + '\\n');
await compileContent(options);
assert(fs.readFileSync(path.join(options.siteDir, 'build/generated/warnings.txt'), 'utf8').includes('twiki-unrecognized (1)'));
const production = path.join(${JSON.stringify(f.root)}, 'production');
fs.mkdirSync(production);
await compileContent({ ...options, siteDir: production, development: false });
assert.equal(calls, 2);
console.log('highlighter lifecycle passed');
`
			],
			{ encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 20_000 }
		);
		expect(output).toContain('highlighter lifecycle passed');
	} finally {
		f.cleanup();
	}
}, 25_000);

test('development size checks reject assets that outgrow a previously validated copy', async () => {
	const f = fixture();
	try {
		f.write('image.svg', '<svg/>');
		f.git(f.course, 'add', 'image.svg');
		const run = () => compileContent({ siteDir: f.site, repoRoot: f.root, development: true });
		await run();
		await run();
		writeFileSync(path.join(f.course, 'image.svg'), Buffer.alloc(25 * 1024 * 1024 + 1, 32));
		await expect(run()).rejects.toThrow('Content exceeds the deployment asset limit');
	} finally {
		f.cleanup();
	}
});

test('compiler discovery excludes linked notes and assets while retaining ordinary sources', async () => {
	const f = fixture();
	try {
		const outside = path.join(f.root, 'private.md');
		writeFileSync(outside, '# Outside vault secret');
		symlinkSync(outside, path.join(f.course, 'linked.md'));
		symlinkSync(outside, path.join(f.course, 'linked.svg'));
		f.git(f.course, 'add', 'linked.md', 'linked.svg');
		await f.run();
		expect(f.pages()['course/source.json']).toBeDefined();
		expect(f.pages()['course/linked.json']).toBeUndefined();
		expect(existsSync(path.join(f.site, 'build/generated/assets/course/linked.svg'))).toBe(false);
		expect(JSON.stringify(f.pages())).not.toContain('Outside vault secret');
	} finally {
		f.cleanup();
	}
});

test('an explicit asset change reads fresh bytes even when filesystem identities collide', async () => {
	const f = fixture();
	try {
		f.write('image.svg', '<svg>before</svg>');
		f.git(f.course, 'add', 'image.svg');
		const source = path.join(f.course, 'image.svg');
		const destination = path.join(f.site, 'build/generated/assets/course/image.svg');
		await f.run(true, false, f.site, true);
		const originalStat = fs.statSync;
		const observed = originalStat(source, { bigint: true });
		f.write('image.svg', '<svg>after!</svg>');
		const stats = spyOn(fs, 'statSync').mockImplementation(((
			...args: Parameters<typeof originalStat>
		) => {
			if (String(args[0]) === source && args[1]?.bigint) return observed;
			return originalStat(...args);
		}) as typeof originalStat);
		try {
			await compileContent({
				siteDir: f.site,
				repoRoot: f.root,
				publicEdition: false,
				development: true,
				changedInputs: new Set([source])
			});
			expect(readFileSync(destination, 'utf8')).toBe('<svg>after!</svg>');
		} finally {
			stats.mockRestore();
		}
	} finally {
		f.cleanup();
	}
});

test('Markdown edits avoid rereading unchanged assets in development and still publish asset edits', async () => {
	const f = fixture();
	let restore: (() => void) | undefined;
	try {
		f.write('image.svg', '<svg>before</svg>');
		f.git(f.course, 'add', 'image.svg');
		const source = path.join(f.course, 'image.svg');
		const output = path.join(f.site, 'build/generated/assets/course/image.svg');
		const run = () => compileContent({ siteDir: f.site, repoRoot: f.root, development: true });
		await run();
		const cache = path.join(f.site, 'build/generated/cache');
		const index = JSON.parse(readFileSync(path.join(cache, 'content-current-full.json'), 'utf8'));
		const unchangedDocument = path.join(cache, index.pages['course/unrelated.md'].document);
		const unchangedBody = path.join(cache, index.pages['course/unrelated.md'].body);
		await run();
		const unchangedOutput = path.join(f.site, 'build/generated/pages/course/unrelated.json');
		const read = spyOn(fs, 'readFileSync');
		const mkdir = spyOn(fs, 'mkdirSync');
		restore = () => {
			read.mockRestore();
			mkdir.mockRestore();
		};
		// Installing a reader spy changes its identity; prime copies with that reader first.
		await run();
		read.mockClear();
		mkdir.mockClear();
		f.write('source.md', '# Source\n\nA Markdown-only edit.\n');
		await run();
		expect(read.mock.calls.filter(([file]) => file === source || file === output)).toHaveLength(0);
		expect(
			read.mock.calls.filter(
				([file]) => file === unchangedDocument || file === unchangedOutput || file === unchangedBody
			)
		).toHaveLength(0);
		expect(
			mkdir.mock.calls.filter(([directory]) => directory === path.dirname(output))
		).toHaveLength(0);
		read.mockRestore();
		mkdir.mockRestore();
		restore = undefined;
		f.write('image.svg', '<svg>after!</svg>');
		await run();
		expect(readFileSync(output, 'utf8')).toBe('<svg>after!</svg>');
		const expected = readFileSync(unchangedOutput, 'utf8');
		writeFileSync(unchangedBody, '{}');
		await run();
		expect(readFileSync(unchangedOutput, 'utf8')).toBe(expected);
		expect(JSON.parse(readFileSync(unchangedBody, 'utf8')).html).toContain('Unchanged content');
	} finally {
		restore?.();
		f.cleanup();
	}
});

test('ordinary dev edits skip unchanged source reads and match a fresh production compile', async () => {
	const f = fixture();
	try {
		await f.run(true, false, f.site, true);
		f.write('source.md', '# Source\n\n[[target]]\n\nOrdinary body edit.\n');
		const source = path.join(f.course, 'source.md');
		const unrelated = path.join(f.course, 'unrelated.md');
		const read = spyOn(fsDefault, 'readFileSync');
		try {
			await f.run(true, false, f.site, true);
			expect(read.mock.calls.filter(([file]) => String(file) === unrelated)).toHaveLength(0);
			expect(read.mock.calls.filter(([file]) => String(file) === source)).toHaveLength(1);
		} finally {
			read.mockRestore();
		}
		await f.reference();
	} finally {
		f.cleanup();
	}
}, 20_000);

test('identical and ordinary note builds skip unchanged ASTs and body serialization while updating backlinks and recovering missing outputs', async () => {
	const f = fixture();
	try {
		await f.run();
		const unchanged = path.join(f.site, 'build/generated/pages/course/unrelated.json');
		const stamp = statSync(unchanged).mtimeMs;
		expect(await f.run()).toContain('incremental resolution, 0 dirty bodies, 0 ASTs loaded');
		f.write('source.md', '# Renamed source title\n\n[[target]]\n\nEdited body.\n');
		expect(await f.run()).toContain('incremental resolution, 1 dirty bodies, 1 ASTs loaded');
		expect(statSync(unchanged).mtimeMs).toBe(stamp);
		expect(JSON.parse(f.pages()['course/target.json']).backlinks).toContainEqual({
			slug: 'course/source',
			title: 'Renamed source title'
		});
		await f.reference();
		rmSync(unchanged);
		expect(await f.run()).toContain('incremental resolution, 0 dirty bodies, 0 ASTs loaded');
		expect(existsSync(unchanged)).toBe(true);
		const cache = path.join(f.site, 'build/generated/cache');
		const index = JSON.parse(readFileSync(path.join(cache, 'content-current-full.json'), 'utf8'));
		writeFileSync(path.join(cache, index.pages['course/unrelated.md'].body), '{}');
		expect(await f.run()).toContain('incremental resolution, 1 dirty bodies, 1 ASTs loaded');
		await f.reference();
	} finally {
		f.cleanup();
	}
}, 20_000);

test('a section edit reloads only its note and the page embedding that section', async () => {
	const f = fixture();
	try {
		const writeDetails = (text: string) =>
			f.write('target.md', `# Target\n\n## Details\n\n${text}\n\n## Examples\n\nStable example.\n`);
		f.write('source.md', '# Source\n\n![[target#Details]]\n');
		f.write('unrelated.md', '# Examples\n\n![[target#Examples]]\n');
		writeDetails('Original details.');
		await f.run();
		const examples = f.pages()['course/unrelated.json'];
		expect(JSON.parse(examples).html).toContain('Stable example.');

		writeDetails('Original details.\n\nAdditional details.');
		expect(await f.run()).toContain('2 dirty bodies, 2 ASTs loaded');
		const pages = f.pages();
		expect(JSON.parse(pages['course/source.json']).html).toContain('Additional details.');
		expect(pages['course/unrelated.json']).toBe(examples);
		await f.reference();
	} finally {
		f.cleanup();
	}
}, 20_000);

test('scoped builds reuse a shifted section until its content changes', async () => {
	const f = fixture();
	const previousScope = process.env.TWIKI_SCOPE_OUTPUT;
	const scope = path.join(f.root, 'scoped');
	const writeTarget = (details: string, example: string) =>
		f.write('target.md', `# Target\n\n## Details\n\n${details}\n\n## Examples\n\n${example}\n`);
	const source = () => ({
		full: f.pages()['course/source.json'],
		scoped: readFileSync(path.join(scope, 'course/source.json'), 'utf8')
	});
	try {
		process.env.TWIKI_SCOPE_OUTPUT = scope;
		f.write('publish.yaml', 'include:\n  - "**"\nexclude:\n  - source.md\n');
		f.write('source.md', '# Source\n\n![[target#Examples]]\n');
		writeTarget('Details.', 'First example.');
		await f.run();
		const original = source();
		expect(JSON.parse(original.scoped).html).toContain('First example.');

		writeTarget('Details.\n\nAnother paragraph.', 'First example.');
		expect(await f.run()).toContain('1 dirty bodies,');
		expect(source()).toEqual(original);

		writeTarget('Details.\n\nAnother paragraph.', 'Revised example.');
		expect(await f.run()).toContain('2 dirty bodies,');
		const revised = source();
		expect(JSON.parse(revised.full).html).toContain('Revised example.');
		expect(JSON.parse(revised.scoped).html).toContain('Revised example.');
		await f.reference();
		expect(source().scoped).toBe(revised.scoped);
	} finally {
		if (previousScope === undefined) delete process.env.TWIKI_SCOPE_OUTPUT;
		else process.env.TWIKI_SCOPE_OUTPUT = previousScope;
		f.cleanup();
	}
}, 20_000);

test('a newly available block refreshes nested public embeds', async () => {
	const f = fixture();
	try {
		f.write('source.md', '# Source\n\n![[target#^detail]]\n');
		f.write('unrelated.md', '# Nested\n\n![[source]]\n');
		await f.run(true, true);
		f.write('target.md', '# Target\n\nAdded detail. ^detail\n');
		expect(await f.run(true, true)).toContain('3 dirty bodies, 3 ASTs loaded');
		expect(JSON.parse(f.pages()['course/unrelated.json']).html).toContain('Added detail.');
		await f.reference(true);
	} finally {
		f.cleanup();
	}
}, 20_000);

test('new/deleted/renamed paths and transclusion changes preserve full compiler output and prune obsolete PageDocs', async () => {
	const f = fixture();
	try {
		f.write('source.md', '# Source\n\n![[target#Details]]\n');
		await f.run();
		f.write('target.md', '# Target\n\n## Details\n\nChanged embedded content.\n');
		expect(await f.run()).toContain('incremental resolution, 2 dirty bodies, 2 ASTs loaded');
		expect(JSON.parse(f.pages()['course/source.json']).html).toContain('Changed embedded content');
		await f.reference();
		f.write('nested/target.md', '# A new ambiguous target\n');
		f.git(f.course, 'add', '.');
		expect(await f.run()).toContain('replayed link lookups');
		await f.reference();
		f.git(f.course, 'mv', 'unrelated.md', 'renamed.md');
		expect(await f.run()).toContain('replayed link lookups');
		expect(f.pages()['course/unrelated.json']).toBeUndefined();
		await f.reference();
		f.git(f.course, 'rm', '-f', 'nested/target.md');
		await f.run();
		expect(f.pages()['course/nested/target.json']).toBeUndefined();
		await f.reference();
	} finally {
		f.cleanup();
	}
}, 20_000);

test('path changes reuse unchanged bodies while resolving assets inside transclusions in both editions', async () => {
	const f = fixture();
	try {
		f.write('source.md', '# Source\n\n![[target#Details]]\n');
		f.write('target.md', '# Target\n\n## Details\n\n[[demo]]\n');
		for (const publicEdition of [false, true]) {
			const compile = () => f.run(true, publicEdition);
			const resolution = publicEdition ? 'full resolution fallback' : 'replayed link lookups';
			await compile();
			f.write('nested/target.md', '# Another target\n\n[[source]]\n');
			f.git(f.course, 'add', 'nested/target.md');
			expect(await compile()).toContain(
				`${resolution}, 1 dirty bodies, ${publicEdition ? 5 : 3} ASTs loaded`
			);
			await f.reference(publicEdition);
			f.write('demo.html', '<p>Demo</p>');
			f.git(f.course, 'add', 'demo.html');
			expect(await compile()).toContain(`${resolution}, 2 dirty bodies`);
			expect(JSON.parse(f.pages()['course/source.json']).html).toContain('/course/demo.html');
			await f.reference(publicEdition);
			f.git(f.course, 'rm', '-f', 'nested/target.md');
			expect(await compile()).toContain(`${resolution}, 0 dirty bodies`);
			f.git(f.course, 'rm', '-f', 'demo.html');
			expect(await compile()).toContain(`${resolution}, 2 dirty bodies`);
			await f.reference(publicEdition);
		}
	} finally {
		f.cleanup();
	}
}, 20_000);

test('edition policies invalidate cached public bodies and cannot reuse full private output', async () => {
	const f = fixture();
	try {
		await f.run(true, false);
		await f.run(true, true);
		expect(await f.run(true, true)).toContain(
			'incremental resolution, 0 dirty bodies, 0 ASTs loaded'
		);
		f.write('publish.yaml', 'include:\n  - "**"\nexclude:\n  - target.md\n');
		expect(await f.run(true, true)).toContain('full resolution fallback');
		const locked = JSON.parse(f.pages()['course/target.json']);
		expect(locked.locked).toBe(true);
		expect(locked.html).toBe('');
		expect(locked.markdown).toBeUndefined();
		await f.reference(true);
		await f.run(true, false);
		await f.reference(false);
	} finally {
		f.cleanup();
	}
}, 20_000);

test('transclusion closure preserves nested/cyclic expansion order and leaves unrelated edits incremental', async () => {
	const f = fixture();
	try {
		f.write('source.md', '# Source\n\n![[target]]\n');
		f.write('target.md', '# Target\n\n![[third]]\n');
		f.write('third.md', '# Third\n\n![[fourth]]\n');
		f.write('fourth.md', '# Fourth\n\n![[fifth]]\n');
		f.write('fifth.md', '# Fifth\n\n![[source]]\n');
		f.git(f.course, 'add', '.');
		await f.run();
		f.write('unrelated.md', '# Unrelated\n\nOnly this note changes.\n');
		expect(await f.run()).toContain('incremental resolution, 1 dirty bodies, 1 ASTs loaded');
		await f.reference();
		f.write('fifth.md', '# Fifth\n\nNew embedded body. ![[source]]\n');
		expect(await f.run()).toContain('5 ASTs loaded');
		await f.reference();
	} finally {
		f.cleanup();
	}
}, 20_000);

test('portable compact cache restores into a fresh site and reconstructs corrupt final documents without loading ASTs', async () => {
	const f = fixture();
	try {
		f.write(
			'source.md',
			'---\naliases: [unused-alias]\n---\n# Source\n\n[[missing]]\n\n```unrecognized-fixture-language\nplain text\n```\n'
		);
		await f.run();
		const cache = path.join(f.site, 'build/generated/cache');
		const originalWarnings = readFileSync(
			path.join(f.site, 'build/generated/warnings.txt'),
			'utf8'
		);
		const originalManifest = f.manifest();
		expect(await f.run()).toContain('incremental resolution, 0 dirty bodies, 0 ASTs loaded');
		expect(f.manifest()).toEqual(originalManifest);
		expect(readFileSync(path.join(f.site, 'build/generated/warnings.txt'), 'utf8')).toBe(
			originalWarnings
		);
		const compactBytes = readFileSync(path.join(cache, 'content-current-full.json'), 'utf8');
		expect(compactBytes).not.toContain(f.root);
		const restored = path.join(f.root, 'restored');
		mkdirSync(restored);
		cpSync(cache, path.join(restored, 'build/generated/cache'), { recursive: true });
		expect(await f.run(true, false, restored)).toContain(
			'incremental resolution, 0 dirty bodies, 0 ASTs loaded'
		);
		expect(f.pages(restored)).toEqual(f.pages());
		expect(f.manifest(restored)).toEqual(originalManifest);
		const index = JSON.parse(compactBytes);
		writeFileSync(path.join(cache, index.pages['course/source.md'].document), '{}');
		expect(await f.run()).toContain('incremental resolution, 0 dirty bodies, 0 ASTs loaded');
		expect(f.pages()).toEqual(f.pages(restored));
		writeFileSync(path.join(cache, 'content-current-full.json'), '{}');
		expect(await f.run()).toContain('full resolution fallback');
		expect(f.pages()).toEqual(f.pages(restored));
		expect(f.manifest()).toEqual(originalManifest);
		expect(await f.run(true, true)).toContain('4 cached, 0 parsed');
		await f.reference(true);
		const warnings = (site: string) =>
			readFileSync(path.join(site, 'build/generated/warnings.txt'), 'utf8');
		expect(warnings(f.site)).toBe(warnings(path.join(f.root, 'reference')));
		expect(warnings(f.site)).toContain('unrecognized-fixture-language (1)');
		expect(warnings(f.site)).toContain('unused-alias');
	} finally {
		f.cleanup();
	}
}, 20_000);

test('HTML asset universe changes invalidate bodies and failed public validation preserves the last cache selection', async () => {
	const f = fixture();
	try {
		f.write('source.md', '# Source\n\n[[demo]]\n');
		f.write('demo.html', '<p>First demo</p>');
		f.git(f.course, 'add', '.');
		await f.run();
		f.write('demo.html', '<p>Updated demo bytes</p>');
		expect(await f.run()).toContain('incremental resolution, 0 dirty bodies, 0 ASTs loaded');
		expect(readFileSync(path.join(f.site, 'build/generated/assets/course/demo'), 'utf8')).toBe(
			'<p>Updated demo bytes</p>'
		);
		await f.reference();
		f.git(f.course, 'rm', '-f', 'demo.html');
		expect(await f.run()).toContain('replayed link lookups, 1 dirty bodies, 1 ASTs loaded');
		await f.reference();
		f.write('demo.html', '<p>Restored demo</p>');
		f.git(f.course, 'add', 'demo.html');
		expect(await f.run()).toContain('replayed link lookups, 1 dirty bodies, 1 ASTs loaded');
		expect(JSON.parse(f.pages()['course/source.json']).html).toContain('/course/demo.html');
		await f.reference();
		await f.run(true, true);
		const selection = path.join(f.site, 'build/generated/cache/content-current-public.json');
		const previous = readFileSync(selection, 'utf8');
		f.write('publish.yaml', 'include:\n  - README.md\n  - source.md\n  - unrelated.md\n');
		f.write('source.md', '# Source\n\n![[target]]\n');
		await expect(f.run(true, true)).rejects.toThrow('transclusion requires explicit publication');
		expect(readFileSync(selection, 'utf8')).toBe(previous);
	} finally {
		f.cleanup();
	}
}, 20_000);

for (const discovery of ['git', 'filesystem'] as const) {
	test(`development discovery follows added and renamed files (${discovery})`, async () => {
		const f = fixture();
		const options = { siteDir: f.site, repoRoot: f.root, publicEdition: false, development: true };
		try {
			if (discovery === 'filesystem') {
				writeFileSync(
					path.join(f.root, 'twiki.config.json'),
					JSON.stringify({ version: 1, contentDir: 'content', discovery, publication: 'public' })
				);
				rmSync(path.join(f.root, '.git'), { recursive: true });
				rmSync(path.join(f.course, '.git'), { recursive: true });
			}
			const first = await compileContent(options);
			f.write('assets/new.svg', '<svg>new asset</svg>');
			if (discovery === 'git') f.git(f.course, 'add', 'assets/new.svg');
			const added = await compileContent({ ...options, previous: first });
			expect(added.discovery.files.find((file) => file.rel === 'course/assets/new.svg')?.kind).toBe(
				'asset'
			);
			const emitted = path.join(f.site, 'build/generated/assets/course/assets/new.svg');
			expect(readFileSync(emitted, 'utf8')).toBe('<svg>new asset</svg>');
			if (discovery === 'git') f.git(f.course, 'mv', 'assets/new.svg', 'assets/new.dat');
			else
				fs.renameSync(path.join(f.course, 'assets/new.svg'), path.join(f.course, 'assets/new.dat'));
			const renamed = await compileContent({ ...options, previous: added });
			expect(renamed.discovery.files.some((file) => file.rel.endsWith('/new.svg'))).toBe(false);
			expect(
				renamed.discovery.files.find((file) => file.rel === 'course/assets/new.dat')?.kind
			).toBe('other');
			expect(existsSync(emitted)).toBe(false);
			await f.reference();
		} finally {
			f.cleanup();
		}
	}, 20_000);
}

test('course recaps and source credits require an opted-in course and a readable note', async () => {
	const f = fixture();
	try {
		f.write('publish.yaml', 'include: [README.md]\n');
		f.write('paper.pdf', 'Test attachment');
		f.git(f.course, 'add', 'paper.pdf');
		f.write(
			'source.md',
			`---
description: A short recap.
sources: ["[[target|The paper]]", "[[paper.pdf|Print]]", "A citation"]
answer_source: study
---
# Source

A different opening paragraph.
`
		);
		const page = (name: string) => JSON.parse(f.pages()[`course/${name}.json`]);
		await f.run();
		expect(page('source').recap).toBeUndefined();
		expect(page('source').properties[0].name).toBe('sources');
		f.write('README.md', '---\nlayout: course\n---\n# Course\n');
		await f.run();
		expect(page('source')).toMatchObject({
			recap: 'A short recap.',
			sources: {
				name: 'sources',
				value: {
					kind: 'list',
					values: [
						{ kind: 'link', href: '/course/target', label: 'The paper' },
						{ kind: 'link', href: '/course/paper.pdf', label: 'Print', isAsset: true },
						'A citation'
					]
				}
			},
			properties: [{ name: 'answer_source', value: 'study' }]
		});
		expect(page('target').recap).toBeUndefined();
		await f.run(true, true);
		expect(page('source').locked).toBe(true);
		expect(page('source').recap).toBeUndefined();
		expect(page('source').sources).toBeUndefined();
	} finally {
		f.cleanup();
	}
}, 20_000);

test('site indexes follow child metadata, visibility and graph changes on incremental builds', async () => {
	const f = fixture();
	try {
		f.write('README.md', '---\nlayout: course\nterm: Spring 2026\n---\n');
		f.write('publish.yaml', 'include: [README.md]\n');
		f.write('source.md', '---\nsection: 2\n---\n# Homework\n');
		f.write(
			'lectures/index.md',
			'---\ntitle: Lectures\nlayout: lectures\nsection: 1\ndescription: Choose a topic.\n---\n'
		);
		f.write('hidden.md', '---\ndraft: true\nsection: 3\n---\n# Draft\n');
		const lecture = (number: number, title: string, metadata = '') =>
			`---\ntype: lecture\nnumber: ${number}\ntitle: ${title}\n${metadata}\n---\nA private lecture. #inline\n`;
		f.write(
			'lectures/a.md',
			lecture(
				14,
				'Accessibility',
				'description: Check contrast.\ndate: 2026-03-05\ntags: [lecture, accessibility, wcag, wcag, assistive-technology]'
			)
		);
		f.write('lectures/b.md', lecture(2, 'Design', 'inferred_date: 2026-01-22'));
		f.write('lectures/extra.md', '# Extra\n');
		f.write('unrelated.md', lecture(1, 'Outside this folder'));
		f.git(f.course, 'add', '.');
		const page = (name: string) => JSON.parse(f.pages()[`course/${name}.json`]);
		await f.run();
		const home = page('README');
		expect(home.listing).toEqual({
			kind: 'sections',
			term: 'Spring 2026',
			entries: [
				{ slug: 'course/lectures/', title: 'Lectures', description: 'Choose a topic.' },
				{ slug: 'course/source', title: 'Homework' }
			]
		});
		expect(home.markdown.trim()).toBe('');
		expect(home.links).toEqual(['course/lectures/', 'course/source']);
		expect(page('source').backlinks.map((link: { slug: string }) => link.slug)).toContain(
			'course/README'
		);
		expect(page('lectures/index').listing).toEqual({
			kind: 'lectures',
			entries: [
				{ slug: 'course/lectures/b', number: 2, title: 'Design' },
				{
					slug: 'course/lectures/a',
					number: 14,
					title: 'Accessibility',
					description: 'Check contrast.',
					date: '2026-03-05',
					tags: ['wcag', 'assistive-technology']
				}
			]
		});
		expect(page('lectures/a').title).toBe('Lecture 14: Accessibility');
		f.write(
			'lectures/a.md',
			lecture(
				14,
				'Accessibility',
				'description: Use a keyboard.\ndate: 2026-02-30\ntag: keyboard, wcag'
			)
		);
		await f.run();
		expect(page('lectures/index').listing.entries[1]).toEqual({
			slug: 'course/lectures/a',
			number: 14,
			title: 'Accessibility',
			description: 'Use a keyboard.',
			tags: ['keyboard', 'wcag']
		});
		f.write('publish.yaml', 'include: [README.md, lectures/index.md]\n');
		await f.run(true, true);
		expect(page('lectures/index').listing.entries[1]).toEqual({
			slug: 'course/lectures/a',
			number: 14,
			title: 'Accessibility'
		});
		f.write('publish.yaml', 'include: [README.md]\n');
		f.write('lectures/a.md', lecture(1, 'Introduction'));
		f.write('source.md', '# Unlisted\n');
		await f.run();
		expect(page('lectures/index').listing.entries[0]).toEqual({
			slug: 'course/lectures/a',
			number: 1,
			title: 'Introduction'
		});
		expect(page('README').links).toEqual(['course/lectures/']);
		expect(page('source').backlinks).toEqual([]);
		await f.reference();
		await f.run(true, true);
		expect(page('README').listing.entries).toEqual([
			{ slug: 'course/lectures/', title: 'Lectures' }
		]);
		expect(page('lectures/index').listing).toBeUndefined();

		writeFileSync(
			path.join(f.root, 'twiki.config.json'),
			JSON.stringify({
				version: 1,
				site: { navigation: { order: 'index' } }
			})
		);
		f.write('exams/practice/z.md', '---\nsection: 3\n---\n# Zulu\n');
		f.write('exams/practice/a.md', '---\nsection: 4\n---\n# Alpha\n');
		f.git(f.course, 'add', 'exams');
		await f.run();
		const course = createContentModel(f.manifest()).navTree()[0];
		expect(course.children.slice(0, 3).map((node) => node.segment)).toEqual([
			'README',
			'lectures',
			'exams'
		]);
		const practice = course.children[2].children[0];
		expect(practice.children.map((node) => node.segment)).toEqual(['z', 'a']);

		writeFileSync(
			path.join(f.root, 'twiki.config.json'),
			JSON.stringify({
				version: 1,
				contentDir: 'content',
				discovery: 'git',
				publication: 'policies',
				showLockedOutlines: false
			})
		);
		await f.run(true, true);
		expect(page('README').listing.entries).toEqual([]);
		expect(page('README').links).toEqual([]);
	} finally {
		f.cleanup();
	}
}, 20_000);

test('invalid page logos warn without hiding the title or leaving a stale icon', async () => {
	const f = fixture();
	const logoWarnings = createLogoWarningReporter(f.site);
	const warn = spyOn(console, 'warn').mockImplementation(() => {});
	try {
		const writeLogo = (value: string) =>
			f.write('source.md', `---\nlogo: ${value}\n---\n# Source\n`);
		writeLogo('book-open');
		await f.run();
		expect(f.manifest().pages['course/source'].logo?.name).toBe('book-open');

		writeLogo('book-opne');
		f.write('target.md', '---\nlogo: { node: [] }\n---\n# Target\n');
		await f.run();
		logoWarnings.reportChanges();
		expect(warn).toHaveBeenCalledTimes(2);
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining('course/source.md: Unknown Lucide icon "book-opne"')
		);
		expect(warn).toHaveBeenCalledWith(
			expect.stringContaining('course/target.md: Expected a non-empty Lucide icon name')
		);
		const source = JSON.parse(f.pages()['course/source.json']);
		expect(source.title).toBe('Source');
		expect(source).not.toHaveProperty('logo');
		expect(source).not.toHaveProperty('properties');
		expect(f.manifest().pages['course/target'].logo).toBeUndefined();
		fs.appendFileSync(path.join(f.site, 'build/generated/warnings.txt'), 'unrelated warning\n');
		logoWarnings.reportChanges();
		expect(warn).toHaveBeenCalledTimes(2);

		writeLogo('book-open');
		f.write('target.md', '# Target\n');
		await f.run();
		warn.mockClear();
		logoWarnings.reportChanges();
		expect(warn).not.toHaveBeenCalled();
		expect(f.manifest().pages['course/source'].logo?.name).toBe('book-open');
	} finally {
		warn.mockRestore();
		f.cleanup();
	}
}, 20_000);

test('guide and collection order follows edits without exposing private labels or link order', async () => {
	const f = fixture();
	try {
		f.write(
			'README.md',
			'---\nnavOrder: links\n---\n[[unrelated]]\n\n- [[target#Details]]\n- [[works/index]] · [[source]]\n- [[target]]\n- [[works/index]]\n'
		);
		f.write('works/index.md', '---\nlayout: collection\n---\nKeep this introduction.\n');
		f.write(
			'works/a.md',
			'---\nnumber: "2.10"\nnavTitle: Short\ngroup: Rules\nlogo: book-open\n---\n# Alpha\n'
		);
		f.write('works/z.md', '---\nnumber: "2.9"\ngroup: Rules\n---\n# Zero\n');
		f.write('works/unit/README.md', '---\ntitle: Chapters 1–6\nnumber: "1–6"\norder: 1\n---\n');
		f.write('works/unit/extra.md', '# Inside\n');
		f.write('publish.yaml', 'include: [works/index.md, works/z.md]\n');
		f.git(f.course, 'add', '.');
		const compileNavigation = async (publicEdition = false) => {
			await f.run(true, publicEdition);
			const manifest = f.manifest();
			const course = createContentModel(manifest).navTree()[0];
			const works = course.children.find((child) => child.segment === 'works')!;
			const page = JSON.parse(f.pages()['course/works/index.json']);
			const graphTargets = manifest.graph.links
				.filter((link) => link.source === 'course/README')
				.map((link) => link.target);
			return { course, works, page, graphTargets };
		};
		const { course, works, page } = await compileNavigation();
		expect(course.children.map((node) => node.segment)).toEqual([
			'README',
			'works',
			'target',
			'source',
			'unrelated'
		]);
		expect(works.children.map((node) => node.route)).toEqual([
			'/course/works/unit/README',
			'/course/works/z',
			'/course/works/a'
		]);
		expect(works.children[0].children.map((node) => node.segment)).toEqual(['extra']);
		const alpha = JSON.parse(f.pages()['course/works/a.json']);
		expect(alpha.logo.name).toBe('book-open');
		expect(alpha.logo.node.length).toBeGreaterThan(0);
		expect(alpha.properties).toBeUndefined();
		expect(works.children[2].logo).toEqual(alpha.logo);
		expect(page.listing.entries[2].logo).toEqual(alpha.logo);
		expect(page.links).toEqual(['course/works/unit/README', 'course/works/z', 'course/works/a']);
		expect(page.html).toContain('Keep this introduction.');
		expect(works.children.map((node) => node.title)).toEqual([
			'Chapters 1–6',
			'2.9 — Zero',
			'2.10 — Short'
		]);
		f.write(
			'works/a.md',
			'---\norder: 0\nnavTitle: Private label\ngroup: Private group\nlogo: flask-conical\n---\n# Alpha\n'
		);
		const edited = await compileNavigation();
		expect(edited.works.children[0].title).toBe('Private label');
		expect(edited.works.children[0].logo?.name).toBe('flask-conical');
		expect(edited.page.listing.entries[0].logo.name).toBe('flask-conical');
		expect(edited.course.children.map((node) => node.segment)).toEqual(
			course.children.map((node) => node.segment)
		);
		f.write(
			'README.md',
			'---\nnavOrder: links\n---\n1. [[target]]\n2. [[source]]\n3. [[works/index]]\n'
		);
		expect((await compileNavigation()).course.children[1].segment).toBe('target');
		const restricted = await compileNavigation(true);
		expect(restricted.course.children[0].segment).toBe('works');
		expect(restricted.graphTargets).toEqual(['course/source', 'course/target', 'course/works/']);
		expect(restricted.works.children[0].segment).toBe('z');
		expect(restricted.page.listing.entries[1]).toEqual({ slug: 'course/works/a', title: 'Alpha' });
		expect(restricted.works.children[1].title).toBe('Alpha');
		expect(restricted.works.children[1].logo).toBeUndefined();
		expect(JSON.parse(f.pages()['course/works/a.json'])).not.toHaveProperty('logo');
		await f.reference(true);
	} finally {
		f.cleanup();
	}
}, 20_000);

test('TikZ survives transclusion and copying while private diagrams stay out of public builds', async () => {
	const f = fixture();
	try {
		const fence = [
			'```tikz XOR gate',
			'\\begin{document}',
			'\\begin{tikzpicture}',
			'% [[https://example.org|reference]]',
			'\\node {$x_1 \\oplus x_2$};',
			'\\end{tikzpicture}',
			'\\end{document}',
			'```'
		].join('\n');
		f.write('source.md', '# Source\n\n![[target]]\n');
		f.write(
			'target.md',
			'# Target\n\n> [!tip] Example\n> See below.\n\n%% note %%' + fence + '\n\n^xor'
		);
		await f.run();
		const source = JSON.parse(f.pages()['course/source.json']);
		expect(source.clipboardMarkdown.replace(/^> ?/gm, '')).toContain(fence);
		expect(source.html).toContain('alt="XOR gate"');
		expect(JSON.parse(f.pages()['course/target.json']).description).not.toContain('tikzpicture');
		expect(source.html).toContain('id="xor"');
		const image = source.html.match(/src="data:image\/svg\+xml;base64,([^"]+)"/);
		const svg = Buffer.from(image[1], 'base64').toString();
		expect(svg).toContain('<path');
		expect(svg).not.toContain('<text');
		expect(svg).toContain('svg:target [fill="#000000"]{fill:#e8e5df}');
		expect(source.html).toContain('<picture');
		expect(source.html.match(/data:image\/svg\+xml/g)).toHaveLength(1);
		const searchable = noteSearchInput(source)!.content;
		expect(searchable).toContain('alt="XOR gate"');
		expect(searchable).not.toContain('data:image/svg+xml;base64,');
		const cache = path.join(f.site, 'build/generated/cache');
		const [imageFile] = readdirSync(path.join(cache, 'tikz'));
		const selected = (edition: string) =>
			JSON.parse(
				readFileSync(path.join(cache, `content-files-current-${edition}.json`), 'utf8')
			).filter((file: string) => file.startsWith('tikz/'));
		expect(await f.run()).toContain('0 dirty bodies, 0 ASTs loaded');
		expect(selected('full')).toEqual([`tikz/${imageFile}`]);
		expect(await f.run(true, true)).toContain('tikz: 1 cached, 0 rendered');
		expect(selected('public')).toEqual(selected('full'));
		f.write('source.md', '# Source\n');
		f.write('publish.yaml', 'include:\n  - "**"\nexclude:\n  - target.md\n');
		await f.run(true, true);
		expect(selected('public')).toEqual([]);
		f.write('target.md', '---\ntitle: Target\n---\n\n```tikz\n\\invalid\n```');
		await f.run(true, true);
		expect(JSON.parse(f.pages()['course/target.json']).locked).toBe(true);
		await expect(f.run()).rejects.toThrow('course/target.md:5:1: tikz');
	} finally {
		f.cleanup();
	}
}, 20_000);
