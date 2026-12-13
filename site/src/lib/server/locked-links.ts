import { site } from '../config';
import type { NotePropertyValue, PageDoc } from '../types';
import type { createContentModel } from './content-model';

/** Derive presentation from the reader's manifest, without mutating cached documents. */
export async function withLinkLocks(
	page: PageDoc,
	model: ReturnType<typeof createContentModel>,
	icon: string
): Promise<PageDoc> {
	if (page.locked || !model.hasLockedPages) return page;

	const base = new URL('/' + model.displayRoute(page.slug), site.url);
	function locked(href: string) {
		if (href.startsWith('#')) return false;
		try {
			const url = new URL(href, base);
			return (
				url.origin === base.origin &&
				model.isLockedRoute(decodeURIComponent(url.pathname).replace(/^\/|\/$/g, ''))
			);
		} catch {
			return false;
		}
	}

	const result = { ...page };
	if (page.html.includes('<a ')) {
		const links = new HTMLRewriter().on('a[href]', {
			element(anchor) {
				const href = anchor.getAttribute('href');
				if (href && locked(href)) anchor.append(icon, { html: true });
			}
		});
		result.html = await links.transform(new Response(page.html)).text();
	}
	if (page.listing) {
		result.listing = structuredClone(page.listing);
		for (const entry of result.listing.entries)
			if (model.isLockedRoute(entry.slug.replace(/\/$/, ''))) entry.locked = true;
	}

	function markProperty(value: NotePropertyValue) {
		if (!value || typeof value !== 'object') return;
		if (value.kind === 'link') {
			if (!value.isAsset && locked(value.href)) value.locked = true;
		} else if (value.kind === 'list') value.values.forEach(markProperty);
		else for (const field of value.entries) markProperty(field.value);
	}
	if (page.properties) {
		result.properties = structuredClone(page.properties);
		for (const field of result.properties) markProperty(field.value);
	}
	if (page.sources) {
		result.sources = structuredClone(page.sources);
		markProperty(result.sources.value);
	}
	return result;
}
