import wikiLink, { type Options } from '@flowershow/remark-wiki-link';
import { decodeString } from 'micromark-util-decode-string';
import type { Literal } from 'mdast';
import type { Processor } from 'unified';
import { rewriteMarkdown } from './markdown';

export interface WikiLinkNode extends Literal {
	type: 'wikiLink' | 'embed';
	data: {
		path: string;
		alias?: string;
		hProperties?: { 'data-fs-width'?: string; 'data-fs-height'?: string };
	};
}

declare module 'mdast' {
	interface RootContentMap {
		wikiLink: WikiLinkNode;
	}
	interface PhrasingContentMap {
		wikiLink: WikiLinkNode;
	}
}

export function isWikiLinkNode(node: { type: string }): node is WikiLinkNode {
	return node.type === 'wikiLink' || node.type === 'embed';
}

function removeEmptyWikiAliases(text: string) {
	return text.replace(/(\[\[[^\[\]\r\n|]+?)\\?\|\]\]/g, '$1]]');
}

function escapeCitationLabel(link: string) {
	return link.replace(/^(!?)\[\[(.*?)\]\](?=[(\[])/, '$1[\\[$2\\]]');
}

function escapeTablePipes(table: string) {
	return table.replace(/!?\[\[[^\]\n]*?\]\]|\[\^[^\]\n]*?\]/g, (link) => {
		const target = link.startsWith('[^') ? link.replace('#', '\\#') : link;
		return target.replace(/((^|[^\\])(\\\\)*)\|/g, '$1\\|');
	});
}

export function prepareWikiLinks(source: string) {
	if (!source.includes('[[') && !source.includes('[^')) return source;
	const hasTableDivider = /\|[ \t]*:?-+:?[ \t]*(?:\||$)/m.test(source);
	if (hasTableDivider) source = rewriteMarkdown(source, { table: escapeTablePipes });

	const hasEmptyAliases = source.includes('|]]');
	const hasCitationLabels = source.includes(']](') || source.includes(']][');
	if (!hasEmptyAliases && !hasCitationLabels) return source;
	return rewriteMarkdown(source, {
		text: removeEmptyWikiAliases,
		link: escapeCitationLabel,
		image: escapeCitationLabel,
		linkReference: escapeCitationLabel,
		imageReference: escapeCitationLabel
	});
}

export function wikiAlias(node: WikiLinkNode) {
	const alias = node.data.alias?.trim();
	return alias ? decodeString(alias) : undefined;
}

function wikiTarget(value: string) {
	return decodeString(value.replace(/\\$/, '').trim());
}

export function remarkWikiLinks(this: Processor, { urlResolver }: Options = {}) {
	wikiLink.call(this, {
		urlResolver(target) {
			const filePath = wikiTarget(target.filePath);
			const heading = wikiTarget(target.heading);
			return urlResolver
				? urlResolver({ ...target, filePath, heading })
				: filePath + (heading ? '#' + heading : '');
		}
	});
}
