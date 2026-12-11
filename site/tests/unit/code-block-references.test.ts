import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compileContent } from '../../tooling/compiler';

test('fenced block references retain highlighted code at the anchor and in embeds', async () => {
	const root = mkdtempSync(path.join(tmpdir(), 'twiki-code-block-'));
	const vault = path.join(root, 'vault');
	const site = path.join(root, 'site');
	try {
		mkdirSync(vault);
		mkdirSync(site);
		writeFileSync(
			path.join(root, 'twiki.config.json'),
			JSON.stringify({
				version: 1,
				contentDir: 'vault',
				discovery: 'filesystem',
				publication: 'public'
			})
		);
		writeFileSync(
			path.join(vault, 'index.md'),
			'[[algorithm#^fenced-code]]\n\n![[algorithm#^fenced-code]]\n'
		);
		writeFileSync(
			path.join(vault, 'algorithm.md'),
			'```js\nconst answer = 42;\n```\n\n^fenced-code\n'
		);
		await compileContent({ siteDir: site, repoRoot: root, publicEdition: true });

		const pageHtml = (slug: string) =>
			JSON.parse(readFileSync(path.join(site, `build/generated/pages/${slug}.json`), 'utf8')).html;
		const source = pageHtml('algorithm');
		const reader = pageHtml('index');
		expect(source).toMatch(/<pre\b(?=[^>]*\bid="fenced-code")(?=[^>]*\bclass="shiki\b)[^>]*>/);
		expect(reader).toContain('href="/algorithm#fenced-code"');
		expect(reader).toMatch(/<pre\b[^>]*\bclass="shiki\b[^>]*><code\b[^>]*><span class="line">/);
		expect(reader).toContain('answer');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
