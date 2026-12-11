import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compileContent } from '../../tooling/compiler';

test('plain Obsidian vault compiles private/public editions with links and attachments without Git or source writes', async () => {
	const root = mkdtempSync(path.join(tmpdir(), 'twiki-vault-compiler-'));
	const vault = path.join(root, 'vault');
	const site = path.join(root, '.twiki/site');
	try {
		mkdirSync(path.join(vault, 'nested'), { recursive: true });
		mkdirSync(site, { recursive: true });
		writeFileSync(
			path.join(vault, 'index.md'),
			'# My Vault\n\n[[nested/note|Second note]]\n\n![[picture.png]]\n\n![[nested/note]]\n'
		);
		writeFileSync(
			path.join(vault, 'nested/note.md'),
			[
				'---',
				'title: Second Note',
				'sources: ["https://example.org/reference", "[[index|Home note]]"]',
				'answer_source: instructor',
				'stats: { attempts: 0, complete: false, missing: null }',
				'unsafe: "javascript:alert(1)"',
				'---',
				'# Second Note',
				'',
				'plainvaultcanarybody',
				'',
				'word '.repeat(192).trimEnd(),
				'',
				'$\\text{inline formula}$',
				'',
				'$$',
				'\\text{display formula}',
				'$$',
				'',
				'[[index|Home]]',
				''
			].join('\n')
		);
		writeFileSync(path.join(vault, 'picture.png'), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
		const sourceFiles = ['index.md', 'nested/note.md', 'picture.png'];
		const sourceHashes = () =>
			sourceFiles.map((file) =>
				createHash('sha256')
					.update(readFileSync(path.join(vault, file)))
					.digest('hex')
			);
		const original = sourceHashes();
	const configure = (
		publication: 'private' | 'public' | 'policies',
		showLockedOutlines?: boolean
	) =>
			writeFileSync(
				path.join(root, 'twiki.config.json'),
				JSON.stringify({
					version: 1,
					contentDir: 'vault',
					discovery: 'filesystem',
					publication,
					showLockedOutlines,
					site: { title: 'My Vault', url: 'https://vault.example' }
				})
			);
		configure('private');
		const compiledFull = await compileContent({
			siteDir: site,
			repoRoot: root,
			publicEdition: false
		});
		const full = JSON.parse(
			readFileSync(path.join(site, 'build/generated/content-manifest.json'), 'utf8')
		);
		expect(JSON.parse(JSON.stringify(compiledFull.manifest))).toEqual(full);
		expect(Object.keys(full.pages).sort()).toEqual(['index', 'nested/note']);
		expect(full.pages['nested/note'].publication.public).toBe(false);
		expect(full.pages['nested/note']).not.toHaveProperty('properties');
		expect(readFileSync(path.join(site, 'build/generated/pages/index.json'), 'utf8')).toContain(
			'/nested/note'
		);
		expect(readFileSync(path.join(site, 'build/generated/pages/index.json'), 'utf8')).toContain(
			'plainvaultcanarybody'
		);
		const compiledHidden = await compileContent({
			siteDir: site,
			repoRoot: root,
			publicEdition: true
		});
		const hidden = JSON.parse(
			readFileSync(path.join(site, 'build/generated/content-manifest.json'), 'utf8')
		);
		expect(JSON.parse(JSON.stringify(compiledHidden.manifest))).toEqual(hidden);
		expect(hidden.pages['nested/note'].locked).toBe(true);
		const hiddenDoc = path.join(site, 'build/generated/pages/nested/note.json');
		expect(
			!existsSync(hiddenDoc) || !readFileSync(hiddenDoc, 'utf8').includes('plainvaultcanarybody')
		).toBe(true);
		expect(JSON.parse(readFileSync(hiddenDoc, 'utf8'))).not.toHaveProperty('properties');

		writeFileSync(path.join(vault, 'publish.yaml'), 'include: [welcome.md]');
		writeFileSync(path.join(vault, 'welcome.md'), '# Welcome\n\n[[nested/note|Coursework]]');
		configure('policies', false);
		const withoutOutlines = await compileContent({
			siteDir: site,
			repoRoot: root,
			publicEdition: true
		});
		expect(Object.keys(withoutOutlines.manifest.pages)).toEqual(['welcome']);
		expect(withoutOutlines.manifest.pages.welcome.links).toEqual([]);
		expect(withoutOutlines.manifest.folders).not.toContain('nested');
		expect(existsSync(hiddenDoc)).toBe(false);
		expect(readFileSync(path.join(site, 'build/generated/pages/welcome.json'), 'utf8')).not.toContain(
			'plainvaultcanarybody'
		);

		configure('public');
		const compiledPublished = await compileContent({
			siteDir: site,
			repoRoot: root,
			publicEdition: true
		});
		const published = JSON.parse(
			readFileSync(path.join(site, 'build/generated/content-manifest.json'), 'utf8')
		);
		expect(JSON.parse(JSON.stringify(compiledPublished.manifest))).toEqual(published);
		expect(published.pages['nested/note'].publication.public).toBe(true);
		expect(published.pages['nested/note'].locked).not.toBe(true);
		const doc = JSON.parse(readFileSync(hiddenDoc, 'utf8'));
		expect(doc.html).toContain('plainvaultcanarybody');
	expect(doc.html.match(/class="katex-mathml" data-pagefind-ignore="all"><math\b/g)).toHaveLength(
		2
	);
		expect(doc.html.match(/class="katex-html" aria-hidden="true"/g)).toHaveLength(2);
		expect(doc.html).toContain('class="katex-display"');
		expect(doc.clipboardMarkdown).toContain('$\\text{inline formula}$');
		expect(doc.clipboardMarkdown).toContain('$$\n\\text{display formula}\n$$');
		expect(doc.wordCount).toBe(200);
		expect(doc.readingTime).toBe(1);
		expect(doc.properties).toEqual([
			{
				name: 'sources',
				value: {
					kind: 'list',
					values: [
						{
							kind: 'link',
							href: 'https://example.org/reference',
							label: 'https://example.org/reference'
						},
						{ kind: 'link', href: '/', label: 'Home note' }
					]
				}
			},
			{ name: 'answer_source', value: 'instructor' },
			{
				name: 'stats',
				value: {
					kind: 'map',
					entries: [
						{ name: 'attempts', value: 0 },
						{ name: 'complete', value: false },
						{ name: 'missing', value: null }
					]
				}
			},
			{ name: 'unsafe', value: 'javascript:alert(1)' }
		]);
		expect(existsSync(path.join(site, 'build/generated/public-assets/picture.png'))).toBe(true);
		expect(sourceHashes()).toEqual(original);
		expect(existsSync(path.join(vault, '.git'))).toBe(false);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}, 30_000);
