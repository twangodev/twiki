import { toMarkdown } from 'mdast-util-to-markdown';
import type { Root } from 'mdast';

export interface ContentLicense {
	name: string;
	url: string;
	attribution: string;
	source: string;
	changes?: string;
}

export function appendMarkdownLicense(markdown: string, license?: ContentLicense): string {
	if (!license) return markdown;

	const notice: Root = {
		type: 'root',
		children: [
			{
				type: 'paragraph',
				children: [
					{
						type: 'link',
						url: license.source,
						children: [{ type: 'text', value: license.attribution.replace(/\s+/g, ' ') }]
					},
					{ type: 'text', value: ' · ' },
					{
						type: 'link',
						url: license.url,
						children: [{ type: 'text', value: license.name.replace(/\s+/g, ' ') }]
					},
					{ type: 'text', value: ', unless otherwise noted.' }
				]
			}
		]
	};
	if (license.changes) {
		notice.children.push({
			type: 'paragraph',
			children: [{ type: 'text', value: license.changes.replace(/\s+/g, ' ') }]
		});
	}

	return markdown.trimEnd() + '\n\n' + toMarkdown(notice);
}
