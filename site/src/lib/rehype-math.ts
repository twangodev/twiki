import type { Element, ElementContent, Root } from 'hast';
import { fromHtmlIsomorphic } from 'hast-util-from-html-isomorphic';
import { toText } from 'hast-util-to-text';
import katex, { type KatexOptions } from 'katex';
import type { Plugin } from 'unified';
import { SKIP, visit } from 'unist-util-visit';

type MathOptions = Pick<KatexOptions, 'macros' | 'output'> & {
	ignoreMathmlForSearch?: boolean;
	preserveTexSource?: boolean;
};

declare module 'hast' {
	interface Data {
		texSource?: { expression: string; displayMode: boolean };
	}
}

function hasClass(element: Element, className: string) {
	const classes = element.properties.className;
	return Array.isArray(classes) && classes.includes(className);
}

function findMath(element: Element) {
	if (hasClass(element, 'math-display')) return { sourceNode: element, displayMode: true };
	if (hasClass(element, 'math-inline') || hasClass(element, 'language-math'))
		return { sourceNode: element, displayMode: false };
	if (element.tagName === 'pre') {
		const fencedMath = element.children.find(
			(child) =>
				child.type === 'element' && child.tagName === 'code' && hasClass(child, 'language-math')
		);
		if (fencedMath) return { sourceNode: fencedMath, displayMode: true };
	}
}

export const rehypeMath: Plugin<[MathOptions?], Root> = (options) => (tree, file) => {
	const { ignoreMathmlForSearch, preserveTexSource, ...katexOptions } = options ?? {};
	function renderMath(
		expression: string,
		displayMode: boolean,
		position: Element['position']
	): ElementContent[] {
		const renderOptions: KatexOptions = { ...katexOptions, displayMode, trust: false };
		let html: string;
		try {
			html = katex.renderToString(expression, { ...renderOptions, throwOnError: true });
		} catch (error) {
			const cause = error instanceof Error ? error : new Error(String(error));
			file.message('Could not render math with KaTeX', {
				cause,
				place: position,
				source: 'twiki-math',
				ruleId: cause.name.toLowerCase()
			});
			try {
				html = katex.renderToString(expression, {
					...renderOptions,
					strict: 'ignore',
					throwOnError: false
				});
			} catch {
				return [
					{
						type: 'element',
						tagName: 'span',
						properties: {
							className: ['katex-error'],
							style: 'color:#cc0000',
							title: String(cause)
						},
						children: [{ type: 'text', value: expression }]
					}
				];
			}
		}
		const rendered = fromHtmlIsomorphic(html, { fragment: true });
		if (ignoreMathmlForSearch) {
			visit(rendered, 'element', (element) => {
				if (!hasClass(element, 'katex-mathml')) return;
				element.properties['data-pagefind-ignore'] = 'all';
				return SKIP;
			});
		}
		return rendered.children as ElementContent[];
	}

	visit(tree, 'element', (element, index, parent) => {
		if (index === undefined || !parent) return;
		const math = findMath(element);
		if (!math) return;
		const expression = toText(element, { whitespace: 'pre' });
		const rendered = renderMath(expression, math.displayMode, math.sourceNode.position);
		const mathElement = rendered[0];
		if (preserveTexSource && mathElement?.type === 'element') {
			mathElement.data ??= { position: {} };
			mathElement.data.texSource = {
				expression: expression.trim(),
				displayMode: math.displayMode
			};
		}
		if (mathElement?.type === 'element' && element.properties.id) {
			element.tagName = mathElement.tagName;
			element.properties = { ...mathElement.properties, id: element.properties.id };
			element.children = mathElement.children;
			element.data = mathElement.data;
			rendered[0] = element;
		}
		parent.children.splice(index, 1, ...rendered);
		return [SKIP, index + rendered.length];
	});
};
