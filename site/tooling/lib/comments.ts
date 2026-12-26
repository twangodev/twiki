import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import type { Point } from 'unist';

const markdown = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

/** Obsidian comments apply to prose, never fenced or inline code (notably Mermaid %%). */
export function stripObsidianComments(
	source: string,
	preservePositions = false,
	removed?: (at: number, end: number) => void
): string {
	if (!source.includes('%%')) return source;
	const protectedRanges: { start: number; end: number }[] = [];
	visit(markdown.parse(source), (node) => {
		if (node.type === 'code' || node.type === 'inlineCode') {
			const start = node.position?.start.offset;
			const end = node.position?.end.offset;
			if (start !== undefined && end !== undefined) protectedRanges.push({ start, end });
		}
	});
	const pattern = /%%[\s\S]*?%%/g;
	let result = '',
		cursor = 0;
	for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
		const protectedRange = protectedRanges.find(
			(range) => match!.index >= range.start && match!.index < range.end
		);
		if (protectedRange) {
			pattern.lastIndex = protectedRange.end;
			continue;
		}
		result += source.slice(cursor, match.index);
		removed?.(result.length, pattern.lastIndex);
		if (preservePositions) result += match[0].replace(/[^\r\n]/g, ' ');
		cursor = pattern.lastIndex;
	}
	return result + source.slice(cursor);
}

export function diagramSource(input: string) {
	const edits: { at: number; shift: number }[] = [];
	const source = stripObsidianComments(input, false, (at, end) =>
		edits.push({ at, shift: end - at })
	);
	function originalPosition(point: Point) {
		const removed = edits.findLast((edit) => edit.at <= point.offset!);
		if (!removed) return point;
		const offset = point.offset! + removed.shift;
		const lines = input.slice(0, offset).split(/\r?\n/);
		return { line: lines.length, column: lines.at(-1)!.length + 1, offset };
	}
	return { source, tree: markdown.parse(source), originalPosition };
}
