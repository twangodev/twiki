import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compileContent } from '../../tooling/compiler';

test('block references retain highlighted code and rendered math at the anchor and in embeds', async () => {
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
			'[[algorithm#^fenced-code]]\n\n![[algorithm#^fenced-code]]\n\n![[algorithm#^eq]]\n\n![[algorithm]]\n\n## Eq\n'
		);
		writeFileSync(
			path.join(vault, 'algorithm.md'),
			'```js\nconst answer = 42;\n```\n\n^fenced-code\n\n$$\nx^2\n$$\n\n^eq\n\n[Equation](#eq)\n'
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
		expect(source).toMatch(/<span\b(?=[^>]*\bid="eq")(?=[^>]*\bclass="katex-display")[^>]*>/);
		expect(reader).toContain('class="katex-display"');
		expect(reader.match(/id="eq"/g)).toHaveLength(1);
		expect(reader).toContain('<h2 id="eq">');
		expect(reader).toContain('href="/algorithm#eq"');
		expect(source).toContain('href="#eq"');
		const embeddedTarget = reader.match(/href="#(embed-\d+-eq)"/)?.[1];
		expect(embeddedTarget).toBeDefined();
		expect(reader).toContain(`id="${embeddedTarget}"`);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
