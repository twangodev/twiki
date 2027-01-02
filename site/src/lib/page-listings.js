export const compareLabels = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
	.compare;

/** @param {import('./types').ContentManifest['tags']} tags */
export function sortedTags(tags) {
	return Object.keys(tags).sort(compareLabels);
}

/** @param {string[]} slugs @param {import('./types').ContentManifest['pages']} pages */
export function sortedTagPages(slugs, pages) {
	return slugs
		.map((slug) => pages[slug])
		.filter(Boolean)
		.sort(
			(a, b) =>
				Date.parse(b.dates.modified) - Date.parse(a.dates.modified) ||
				compareLabels(a.title, b.title)
		);
}

const pageDate = new Intl.DateTimeFormat('en-US', {
	year: 'numeric',
	month: 'short',
	day: 'numeric',
	timeZone: 'UTC'
});

/** @param {string} [iso] */
export function formatPageDate(iso) {
	return iso ? pageDate.format(new Date(iso)) : '';
}
