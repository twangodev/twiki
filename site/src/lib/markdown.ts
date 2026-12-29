import type { RootContent } from 'mdast';
import { SKIP, visit } from 'unist-util-visit';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

export const markdownParser = unified().use(remarkParse).use(remarkGfm).use(remarkMath).freeze();

type MarkdownRewrites = Partial<Record<RootContent['type'], (source: string) => string>>;

export function rewriteMarkdown(source: string, rewrites: MarkdownRewrites) {
	let result = '';
	let cursor = 0;
	visit(markdownParser.parse(source), Object.keys(rewrites), (node) => {
		if (node.type === 'root') return;
		const start = node.position!.start.offset!;
		const end = node.position!.end.offset!;
		const original = source.slice(start, end);
		const replacement = rewrites[node.type]!(original);
		if (original === replacement) return;
		result += source.slice(cursor, start) + replacement;
		cursor = end;
		return SKIP;
	});
	return result + source.slice(cursor);
}
