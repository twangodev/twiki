import { expect, test } from 'bun:test';
import { parseRmd } from '../../src/lib/rmd';
import { launchBrowser } from '../../tooling/lib/browser';

test('copying rendered math preserves the selected prose and complete LaTeX expressions', async () => {
	const source = String.raw`It takes $O(n^2)$ time.

$$
\frac{a}{b}
$$

Ordinary text.`;
	const { blocks } = await parseRmd(source, 'course', 'note.Rmd', []);
	const block = blocks[0];
	if (block.kind !== 'markdown') throw new Error('Expected rendered prose');
	const bundle = await Bun.build({
		entrypoints: ['./src/lib/components/doc/copy-math.ts'],
		target: 'browser'
	});
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage({ permissions: ['clipboard-read', 'clipboard-write'] });
		await page.route('https://twiki.test/copy-math.js', async (route) =>
			route.fulfill({ contentType: 'text/javascript', body: await bundle.outputs[0].text() })
		);
		await page.route('https://twiki.test/note', (route) =>
			route.fulfill({
				contentType: 'text/html',
				body: `<article class="prose">${block.html}</article>
					<script type="module">
						import { copyMath } from '/copy-math.js';
						document.addEventListener('copy', copyMath);
					</script>`
			})
		);
		await page.goto('https://twiki.test/note');
		async function copy(selector: string) {
			await page.locator(selector).evaluate((element) => {
				window.getSelection()!.selectAllChildren(element);
			});
			await page.keyboard.press('ControlOrMeta+c');
			return page.evaluate(() => navigator.clipboard.readText());
		}

		expect(await copy('article')).toBe(source);
		expect(await copy('p .katex-html')).toBe('$O(n^2)$');
		expect(await copy('.katex-display .katex-html')).toBe('$$\n\\frac{a}{b}\n$$');
		expect(await copy('p:last-child')).toBe('Ordinary text.');
	} finally {
		await browser.close();
	}
});
