import { expect, test } from '@playwright/test';

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
	test(`graph expands its existing canvas and preserves zoom (${reducedMotion})`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.emulateMedia({ reducedMotion });
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await page.goto('/sp26-cs544/README');
		const graph = page.getByRole('img', { name: 'Knowledge graph' });
		await expect(graph).toHaveAttribute('data-graph-ready', 'true');
		const canvas = graph.locator('canvas');
		const original = await canvas.elementHandle();
		await canvas.dispatchEvent('wheel', { deltaY: -150, ctrlKey: true });
		const zoom = await canvas.evaluate(
			(el) => (el as HTMLCanvasElement & { __zoom: { k: number } }).__zoom.k
		);
		expect(zoom).toBeGreaterThan(1);
		const nodeCount = await graph.getAttribute('data-graph-nodes');
		await page.getByRole('button', { name: 'Expand graph' }).click();
		const fullscreen = page.getByRole('dialog', { name: 'Graph canvas' });
		await expect(fullscreen).toBeVisible();
		await expect.poll(async () => Math.round((await canvas.boundingBox())!.width)).toBe(1440);
		expect(await canvas.evaluate((el, original) => el === original, original)).toBe(true);
		expect(
			await canvas.evaluate((el) => (el as HTMLCanvasElement & { __zoom: { k: number } }).__zoom.k)
		).toBeCloseTo(zoom);
		await expect(graph).toHaveAttribute('data-graph-nodes', nodeCount!);
		await expect(fullscreen.getByRole('button', { name: 'Local', exact: true })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await page.keyboard.press('Escape');
		await expect(fullscreen).toHaveCount(0);
		expect(await canvas.evaluate((el, original) => el === original, original)).toBe(true);
		await expect.poll(async () => Math.round((await canvas.boundingBox())!.height)).toBe(250);
		await expect(page.getByRole('button', { name: 'Expand graph' })).toBeFocused();
		expect(errors).toEqual([]);
	});
}

test('fullscreen graph switches to the full folder tree and keeps it mounted across resize', async ({
	page,
	request
}) => {
	test.setTimeout(60_000);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: 1440, height: 900 });
	const data: { nodes: { id: string }[] } = await (await request.get('/graph.json')).json();
	await page.goto('/sp26-cs544/README');
	await page.getByRole('button', { name: 'Expand graph' }).click();
	const fullscreen = page.getByRole('dialog', { name: 'Graph canvas' });
	await expect(fullscreen.getByRole('checkbox', { name: 'Two hops' })).toBeChecked();
	await fullscreen.getByRole('button', { name: 'Global', exact: true }).click();
	const tree = fullscreen.getByRole('group', { name: 'Vault folder tree' });
	await expect(tree).toHaveAttribute('data-graph-ready', 'true', { timeout: 20_000 });
	await expect(tree.locator('[data-kind="note"]')).toHaveCount(data.nodes.length);
	await expect(tree.locator('[data-kind="root"]')).toHaveCount(1);
	const folders = await tree.locator('[data-kind="folder"]').count();
	await expect(tree).toHaveAttribute('data-graph-links', String(data.nodes.length + folders));
	const svg = tree.locator('svg');
	const original = await svg.elementHandle();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect.poll(async () => Math.round((await svg.boundingBox())!.width)).toBe(390);
	expect(await svg.evaluate((el, original) => el === original, original)).toBe(true);
	const scaleRatio = await tree.locator('[data-base-marks]').evaluate((marks) => {
		const { a, b, c, d } = (marks as SVGGElement).getCTM()!;
		return Math.hypot(a, b) / Math.hypot(c, d);
	});
	expect(scaleRatio).toBeCloseTo(1);
	await fullscreen.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(fullscreen).toHaveCount(0);
	await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');
});

test('graph and outline share the preview height token', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/sp26-cs544/README');
	await expect(page.getByRole('img', { name: 'Knowledge graph' })).toHaveAttribute(
		'data-graph-ready',
		'true'
	);
	await page.evaluate(() => {
		document.documentElement.style.setProperty('--graph-preview-height', '280px');
	});
	await expect(page.locator('[data-graph-outer]')).toHaveCSS('height', '280px');
	await expect(page.locator('[data-graph-outer] dialog')).toHaveCSS('height', '280px');
	await expect(page.locator('.doc-toc')).toHaveCSS('max-height', '620px');
	await expect(page.locator('[data-graph-outer] canvas')).toHaveCSS('height', '280px');
});

test('Global shows subfolders at fit and reveals note labels and connections as a large archive zooms in', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const nodes = ['Calculus', 'Physics', 'Statistics'].flatMap((course) =>
		['Lectures', 'Homework', 'Labs', 'Exams'].flatMap((folder) =>
			Array.from({ length: 35 }, (_, i) => ({
				id: `${course}/${folder}/${i + 1}`,
				title: `${folder} note ${i + 1}`,
				tags: []
			}))
		)
	);
	nodes.push({ id: 'Statistics/Exams/Practice/Final', title: 'Practice final', tags: [] });
	await page.route('**/graph.json', (route) => route.fulfill({ json: { nodes, links: [] } }));
	await page.goto('/sp26-cs544/README');
	await page.getByRole('button', { name: 'Open global graph' }).click();
	const tree = page.getByRole('group', { name: 'Vault folder tree' });
	await expect(tree).toHaveAttribute('data-graph-notes', String(nodes.length));
	const subfolderLabels = tree
		.locator('svg text')
		.filter({ hasText: /^(Lectures|Homework|Labs|Exams)$/ });
	await expect(subfolderLabels.first()).toBeVisible();
	const svg = tree.locator('svg');
	const noteLabels = svg.locator('text').filter({ hasText: / note \d+$|^Practice final$/ });
	const practiceBranch = svg.locator(
		'path[data-child-kind="folder"][data-child-id="Statistics/Exams/Practice"]'
	);
	const finalEdge = svg.locator(
		'path[data-child-kind="note"][data-child-id="Statistics/Exams/Practice/Final"]'
	);
	const finalNote = svg.locator('[data-kind="note"][data-id="Statistics/Exams/Practice/Final"]');
	await page.mouse.move(1, 1);
	await svg.focus();
	await expect(practiceBranch).toBeVisible();
	await expect(finalEdge).toBeHidden();
	await expect(noteLabels).toHaveCount(0);
	const box = (await finalNote.boundingBox())!;
	const wheel = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, deltaY: -250 };
	const marker = finalNote.locator('ellipse');
	const markerWidth = () => marker.evaluate((dot) => (dot as SVGEllipseElement).getBBox().width);
	const initialWidth = await markerWidth();
	const moving = await marker.evaluate((el, wheel) => {
		const dot = el as SVGEllipseElement;
		const tree = dot.ownerSVGElement!;
		tree.dispatchEvent(new WheelEvent('wheel', { ...wheel, cancelable: true }));
		return {
			width: dot.getBBox().width,
			labels: tree.querySelectorAll('text[data-label-kind="note"]').length
		};
	}, wheel);
	expect(moving).toEqual({ width: initialWidth, labels: 0 });
	await expect(finalNote).toBeInViewport();
	await expect(finalEdge).toBeVisible();
	await expect.poll(markerWidth).toBeLessThan(initialWidth);
	await expect(noteLabels.first()).toBeVisible();
	const firstLabelCount = await noteLabels.count();
	const opacity = () =>
		svg.locator('[data-note-edges]').evaluate((layer) => Number(getComputedStyle(layer).opacity));
	await expect.poll(opacity).toBeGreaterThan(0);
	const firstOpacity = await opacity();
	await svg.dispatchEvent('wheel', wheel);
	await expect.poll(opacity).toBeGreaterThan(firstOpacity);
	await expect.poll(() => noteLabels.count()).toBeGreaterThan(firstLabelCount);
	await expect(finalEdge).not.toHaveClass(/is-traced/);
	await expect(practiceBranch).toBeVisible();
	await page.keyboard.press('Home');
	await expect(finalEdge).toBeHidden();
	await expect(noteLabels).toHaveCount(0);
	await expect(practiceBranch).toBeVisible();
	await finalNote.hover();
	await expect(svg.locator('.tree-hover-label')).toHaveText('Practice final');
	await expect(finalEdge).toBeVisible();
	await expect(finalEdge).toHaveClass(/is-traced/);
	await expect(practiceBranch).not.toHaveClass(/is-traced/);
	await page.mouse.move(1, 1);
	await expect(finalEdge).toBeHidden();
	await tree.locator('[data-kind="folder"][data-id="Statistics"]').focus();
	await expect(svg.locator('path[data-child-id="Statistics/Exams"]')).toHaveClass(/is-member/);
	await expect(practiceBranch).not.toHaveClass(/is-member/);
	await expect(tree.locator('path[data-child-id="Physics/Exams"]')).not.toHaveClass(/is-member/);
	await expect(tree.locator('path[data-child-kind="note"]:visible')).toHaveCount(0);
});

test('Global navigates a folder tree with pan and zoom when the notes also have tags and wikilinks', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/graph.json', (route) =>
		route.fulfill({
			json: {
				nodes: [
					{ id: 'sp26-cs544/README', title: 'Current', tags: ['topic'] },
					{ id: '/', title: 'Home note', tags: ['topic'] },
					{ id: 'notes/other', title: 'Other', tags: [] }
				],
				links: [
					{ source: 'sp26-cs544/README', target: '/' },
					{ source: 'notes/other', target: 'notes/other' }
				]
			}
		})
	);
	await page.goto('/sp26-cs544/README');
	await page.getByRole('button', { name: 'Open global graph' }).click();
	const tree = page.getByRole('group', { name: 'Vault folder tree' });
	await expect(tree).toHaveAttribute('data-graph-nodes', '6');
	await expect(tree).toHaveAttribute('data-graph-links', '5');
	const svg = tree.locator('svg');
	const viewport = svg.locator('[data-viewport]');
	const beforeZoom = await viewport.getAttribute('transform');
	await page.mouse.move(720, 450);
	await page.mouse.wheel(0, -100);
	await expect.poll(() => viewport.getAttribute('transform')).not.toBe(beforeZoom);
	const beforePan = await viewport.getAttribute('transform');
	await page.mouse.move(100, 140);
	await page.mouse.down();
	await page.mouse.move(155, 170, { steps: 3 });
	await page.mouse.up();
	await expect.poll(() => viewport.getAttribute('transform')).not.toBe(beforePan);
	await svg.focus();
	await page.keyboard.press('Home');
	await expect(viewport).toHaveAttribute('transform', beforeZoom!);
	const note = svg.locator('a[href="/notes/other"]');
	const folder = svg.locator('[data-kind="folder"][data-id="notes"]');
	const folderEdge = svg.locator('path[data-child-kind="folder"][data-child-id="notes"]');
	const noteEdge = svg.locator('path[data-child-kind="note"][data-child-id="notes/other"]');
	const highlighted = svg.locator('[data-hover-neighbors]');
	const background = svg.locator('[data-base-marks]');
	await expect(folderEdge).toBeVisible();
	await folder.hover();
	await expect(svg.locator('[data-kind="note"].is-member')).toHaveAttribute(
		'data-id',
		'notes/other'
	);
	const parentConnection = highlighted.locator('path[data-relation="parent"]');
	const childConnection = highlighted.locator('path[data-relation="child"]');
	await expect(highlighted.locator('path')).toHaveCount(2);
	await expect(parentConnection).toHaveAttribute('d', (await folderEdge.getAttribute('d'))!);
	await expect(childConnection).toHaveAttribute('d', (await noteEdge.getAttribute('d'))!);
	await expect(childConnection).toBeVisible();
	await expect(parentConnection).toHaveCSS('stroke-dasharray', 'none');
	await expect(childConnection).not.toHaveCSS('stroke-dasharray', 'none');
	const parentColor = await parentConnection.evaluate((edge) => getComputedStyle(edge).stroke);
	await expect(childConnection).not.toHaveCSS('stroke', parentColor);
	const parentMarker = highlighted.locator('ellipse[data-relation="parent"]');
	await expect(parentMarker).toHaveCSS('stroke', parentColor);
	await expect(parentMarker).not.toHaveCSS('fill', parentColor);
	const lineWidth = (edge: Element) => parseFloat(getComputedStyle(edge).strokeWidth);
	expect(await parentConnection.evaluate(lineWidth)).toBeGreaterThan(
		await childConnection.evaluate(lineWidth)
	);
	expect(
		await childConnection.evaluate((edge) => {
			let opacity = Number(getComputedStyle(edge).strokeOpacity);
			for (let layer: Element | null = edge; layer; layer = layer.parentElement)
				opacity *= Number(getComputedStyle(layer).opacity);
			return opacity;
		})
	).toBe(1);
	await expect(background).toHaveCSS('opacity', '0.2');
	await expect(svg.locator('[data-base-edges]')).toHaveCSS('opacity', '0.2');
	await page.mouse.wheel(0, -900);
	await expect
		.poll(() => viewport.evaluate((layer) => (layer as SVGGElement).getCTM()!.a))
		.toBeGreaterThan(3);
	await expect(svg.locator('.tree-hover-label')).toHaveText('notes');
	await expect(background).toHaveCSS('opacity', '0.2');
	await expect(svg.locator('[data-base-edges]')).toHaveCSS('opacity', '0.2');
	await folder.click();
	await page.mouse.move(1, 1);
	await expect(background).toHaveCSS('opacity', '1');
	await expect(highlighted).toHaveCount(0);
	await page.keyboard.press('Home');
	await note.focus();
	await expect(noteEdge).toBeVisible();
	await expect(noteEdge).toHaveClass(/is-traced/);
	await expect(folderEdge).not.toHaveClass(/is-traced/);
	await expect(parentConnection).toHaveAttribute('d', (await noteEdge.getAttribute('d'))!);
	await expect(childConnection).toHaveCount(0);
	const home = svg.locator('a[href="/"]');
	await home.focus();
	await expect(tree.locator('.tree-hover-label')).toHaveText('Home note');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/$/);
});

test('Global keeps hover labels stable and can reverse an in-progress zoom', async ({ page }) => {
	const start = Date.now();
	await page.clock.install({ time: start });
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.goto('/sp26-cs544/README');
	await page.getByRole('button', { name: 'Open global graph' }).click();
	const tree = page.getByRole('group', { name: 'Vault folder tree' });
	const svg = tree.locator('svg');
	await expect.poll(async () => Math.round((await svg.boundingBox())?.width ?? 0)).toBe(1440);
	await svg.focus();

	const root = tree.locator('[data-kind="root"]');
	const rootLabel = svg.getByText((await root.getAttribute('aria-label'))!, { exact: true });
	const originalLabel = await rootLabel.elementHandle();
	const labelScale = () =>
		rootLabel.evaluate((label) => {
			const transform = getComputedStyle(label).transform;
			return transform === 'none' ? 1 : new DOMMatrixReadOnly(transform).a;
		});
	await expect.poll(labelScale).toBe(1);
	const hovered = tree.locator('.tree-hover-label');
	await page.mouse.move(1, 1);
	await rootLabel.hover();
	await expect(hovered).toHaveText((await root.getAttribute('aria-label'))!);
	await expect(tree.locator('[data-base-marks]')).toHaveCSS('transition-duration', '0.2s');
	await expect.poll(labelScale).toBeCloseTo(1.1, 3);
	await expect(hovered).toHaveCSS('transition-duration', '0.1s');
	await root.hover();
	await expect(hovered).toHaveText((await root.getAttribute('aria-label'))!);
	await root.focus();
	await page.mouse.move(1, 1);
	const viewport = svg.locator('[data-viewport]');
	const atFit = await viewport.getAttribute('transform');
	await page.clock.pauseAt(start + 60_000);
	await page.keyboard.press('+');
	await page.clock.runFor(32);
	const scale = await viewport.evaluate((group) => (group as SVGGElement).getCTM()!.a);
	expect(scale).toBeGreaterThan(1);
	expect(scale).toBeLessThan(1.39);
	expect(await hovered.evaluate((label, original) => label === original, originalLabel)).toBe(true);

	await page.keyboard.press('-');
	await page.keyboard.press('Home');
	const note = tree.locator('[data-kind="note"]').first();
	await page.clock.resume();
	await expect(viewport).toHaveAttribute('transform', atFit!);
	await svg.focus();
	await expect.poll(labelScale).toBe(1);
	await note.hover();
	await expect(hovered).toHaveText((await note.getAttribute('aria-label'))!);
	await root.hover();
	await expect(hovered).toHaveText((await root.getAttribute('aria-label'))!);
});
