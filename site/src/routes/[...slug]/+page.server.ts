import { error } from '@sveltejs/kit';
import { render } from 'svelte/server';
import LinkLock from '$lib/components/doc/LinkLock.svelte';
import { withLinkLocks } from '$lib/server/locked-links';
import type { EntryGenerator, PageServerLoad } from './$types';
import { requestContent } from '$lib/server/runtime-content';
import { markdownLicenseNotice } from '$lib/content-license';
import type { TocEntry } from '$lib/types';

const lockIcon = render(LinkLock).body;

export const entries: EntryGenerator = async () => {
	if (import.meta.env.VITE_STATIC_EXPORT !== 'true') return [];
	return (await requestContent(undefined).model()).contentEntries().map((slug) => ({ slug }));
};

export const load: PageServerLoad = async ({ params, platform, depends }) => {
	depends('twiki:content');
	const route = params.slug.replace(/^\/+|\/+$/g, '');
	const content = requestContent(platform);
	const model = await content.model();
	const slug = model.pageSlugForRoute(route);
	if (slug) {
		const {
			markdown: _markdown,
			clipboardMarkdown: noteMarkdown,
			...page
		} = await withLinkLocks(await content.page(slug), model, lockIcon);
		const toc: TocEntry[] = page.toc.map((t) => ({ id: t.slug, text: t.text, level: t.depth + 1 }));
		const licenseNotice = markdownLicenseNotice(page.license);
		const clipboardMarkdown =
			noteMarkdown !== undefined && licenseNotice
				? `${noteMarkdown.trimEnd()}\n\n${licenseNotice}\n`
				: noteMarkdown;
		return { kind: 'page' as const, route, page, toc, clipboardMarkdown };
	}
	const listing = model.folderListing(route);
	if (listing) return { kind: 'folder' as const, route, listing, toc: [] as TocEntry[] };
	error(404, 'Page not found');
};
