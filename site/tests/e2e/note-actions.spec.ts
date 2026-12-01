import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { ContentManifest, PageDoc } from '../../src/lib/types';
import { textExportUrl } from '../../src/lib/text-exports';

const manifest: ContentManifest = JSON.parse(
	readFileSync('build/generated/content-manifest.json', 'utf8')
);
const note = Object.values(manifest.pages).find(
	(page) => page.publication.public && page.slug !== 'index'
)!;
const noteRoute = '/' + note.slug.replace(/\/index$/, '');
const { clipboardMarkdown }: PageDoc = JSON.parse(
	readFileSync(`build/generated/pages/${note.slug}.json`, 'utf8')
);

test('copy note writes the full Markdown and puts only the public note URL in chat prompts', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto(noteRoute);
	const actions = page.locator('.note-actions');
	const before = await actions.boundingBox();
	await expect(page.getByRole('link', { name: 'ChatGPT', exact: true })).toBeHidden();
	await page.getByRole('button', { name: 'Copy note', exact: true }).click();
	const notification = page.getByRole('region', { name: /Notifications/ });
	await expect(notification.getByText('Note copied', { exact: true })).toBeVisible();
	expect((await actions.boundingBox())?.height).toBe(before?.height);
	expect(clipboardMarkdown).toBeTruthy();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(clipboardMarkdown);
	const canonicalUrl = await page.locator('link[rel="canonical"]').getAttribute('href');
	expect(canonicalUrl).toBeTruthy();
	const prompt = encodeURIComponent(
		`Use this public note as context for my next question.\n\n${canonicalUrl}`
	);
	for (const [name, url, parameter] of [
		['ChatGPT', 'https://chatgpt.com/', 'prompt'],
		['Claude', 'https://claude.ai/new', 'q']
	]) {
		const link = notification.getByRole('link', { name, exact: true });
		await expect(link).toHaveAttribute('href', `${url}?${parameter}=${prompt}`);
		await expect(link).toHaveAttribute('target', '_blank');
	}
	await notification.getByRole('button', { name: 'Close toast' }).click();
	await expect(notification.getByText('Note copied', { exact: true })).toBeHidden();
});

test('private notes offer paste-only links to chat providers', async ({ page, context }) => {
	const privateNote = Object.values(manifest.pages).find(
		(page) => !page.publication.public && !page.locked && page.slug !== 'index'
	);
	test.skip(!privateNote, 'Requires an authenticated edition with a private note');
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto('/' + privateNote!.slug.replace(/\/index$/, ''));
	await page.getByRole('button', { name: 'Copy note', exact: true }).click();
	const notification = page.getByRole('region', { name: /Notifications/ });
	await expect(notification.getByRole('link', { name: 'ChatGPT', exact: true })).toHaveAttribute(
		'href',
		'https://chatgpt.com/'
	);
	await expect(notification.getByRole('link', { name: 'Claude', exact: true })).toHaveAttribute(
		'href',
		'https://claude.ai/new'
	);
});

test('View Markdown bypasses Svelte page routing', async ({ page }) => {
	const dataRequests: string[] = [];
	page.on('request', (request) => {
		if (/\.md\/__data\.json/.test(request.url())) dataRequests.push(request.url());
	});
	await page.goto(noteRoute);
	const exportPath = textExportUrl(note.slug);
	const responsePromise = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === exportPath && response.request().isNavigationRequest()
	);
	await page.getByRole('link', { name: 'View Markdown', exact: true }).click();
	const response = await responsePromise;
	expect(response.ok()).toBe(true);
	expect(response.headers()['content-type']).toContain('text/markdown');
	expect(dataRequests).toEqual([]);
});

test('clipboard rejection exposes selectable Markdown in place', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator.clipboard, 'writeText', {
			value: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
		});
	});
	await page.goto(noteRoute);
	await page.getByRole('button', { name: 'Copy note', exact: true }).click();
	await expect(page.getByText('Clipboard unavailable. Copy the selected Markdown.')).toBeVisible();
	const fallback = page.getByRole('textbox', { name: 'Note Markdown' });
	await expect(fallback).toBeFocused();
	await expect(fallback).toHaveValue(clipboardMarkdown!);
	expect(await fallback.evaluate((input: HTMLTextAreaElement) => input.selectionEnd)).toBe(
		clipboardMarkdown!.length
	);
});
