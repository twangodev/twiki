import { expect, test } from 'bun:test';
import { compile } from '@tailwindcss/node';
import { expect as browserExpect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../tooling/lib/browser';

test('mobile note fragments land below the sticky header', async () => {
	const entry = new URL('../../src/routes/layout.css', import.meta.url);
	const compiler = await compile(await Bun.file(entry).text(), {
		base: fileURLToPath(new URL('.', entry)),
		onDependency() {}
	});
	const headerClasses = 'sticky top-0 z-30 items-center border-b px-4 py-2';
	const css = compiler.build(['prose', 'size-8', ...headerClasses.split(' ')]);
	const url = 'https://twiki.test/note';
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage({ viewport: { width: 390, height: 600 } });
		await page.route(url, (route) =>
			route.fulfill({
				contentType: 'text/html',
				body: `<!doctype html><meta charset="utf-8"><style>${css}</style>
					<div class="doc-shell doc-shell-listing">
						<header class="doc-mobile-header ${headerClasses}">
							<button class="size-8">Menu</button>
						</header>
						<main class="doc-main">
							<article class="prose">
								<div style="height: 100vh"></div>
								<h2 id="heading">Author heading</h2>
								<p id="paragraph">Paragraph</p>
								<ul><li id="list-item">List item</li></ul>
								<blockquote id="quote"><p>Quote</p></blockquote>
								<pre id="code"><code>example()</code></pre>
								<div style="height: 100vh"></div>
							</article>
						</main>
					</div>`
			})
		);
		const header = page.locator('.doc-mobile-header');
		for (const id of ['heading', 'paragraph', 'list-item', 'quote', 'code']) {
			await page.goto(`${url}#${id}`);
			const target = page.locator(`#${id}`);
			await browserExpect
				.poll(() => target.evaluate((element) => Math.round(element.getBoundingClientRect().top)))
				.toBe(80);
			const bounds = await header.boundingBox();
			expect(bounds?.y).toBe(0);
			expect(bounds!.height).toBeGreaterThan(0);
			expect(bounds!.height).toBeLessThan(80);
		}

		await page.setViewportSize({ width: 1200, height: 600 });
		await browserExpect(header).toBeHidden();
		await browserExpect(page.locator('#heading')).toHaveCSS('scroll-margin-top', '80px');
		await browserExpect(page.locator('#paragraph')).toHaveCSS('scroll-margin-top', '0px');
	} finally {
		await browser.close();
	}
});
