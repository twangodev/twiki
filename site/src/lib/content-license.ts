import { gfmToMarkdown } from 'mdast-util-gfm';
import { mathToMarkdown } from 'mdast-util-math';
import { toMarkdown } from 'mdast-util-to-markdown';
import type { Link, Root, Text } from 'mdast';

export interface ContentLicense {
	name: string;
	url: string;
	attribution: string;
	source: string;
	changes?: string;
}

function licenseText(value: string): Text {
	return { type: 'text', value: value.replace(/\s+/g, ' ') };
}

function licenseLink(label: string, url: string): Link {
	return { type: 'link', url, children: [licenseText(label)] };
}

export function markdownLicenseNotice(license?: ContentLicense): string {
	if (!license) return '';

	const notice: Root = {
		type: 'root',
		children: [
			{
				type: 'paragraph',
				children: [
					licenseLink(license.attribution, license.source),
					{ type: 'text', value: ' · ' },
					licenseLink(license.name, license.url),
					{ type: 'text', value: ', unless otherwise noted.' }
				]
			}
		]
	};
	if (license.changes) {
		notice.children.push({
			type: 'paragraph',
			children: [licenseText(license.changes)]
		});
	}

	return toMarkdown(notice, { extensions: [gfmToMarkdown(), mathToMarkdown()] }).trimEnd();
}

export function attributedMarkdown(markdown: string | undefined, license?: ContentLicense) {
	if (markdown === undefined) return;
	const notice = markdownLicenseNotice(license);
	return notice ? `${markdown.trimEnd()}\n\n${notice}\n` : markdown;
}
