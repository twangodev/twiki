import { Resvg } from '@resvg/resvg-js';
import { expect, test } from 'bun:test';
import { renderTikz, renderTikzBatch } from '../../tooling/lib/tikz';

function diagram(body: string) {
	return String.raw`\begin{document}
\begin{tikzpicture}
${body}
\end{tikzpicture}
\end{document}`;
}

test('a diagram cannot restore graphics saved by its batch neighbor', async () => {
	const save = diagram(String.raw`\special{ps: 2 2 scale gsave}\node {A};`);
	const restore = diagram(String.raw`\special{ps: grestore}\node {A};`);
	await expect(renderTikzBatch([save, restore], () => {})).rejects.toMatchObject({ index: 1 });
});

test('earlier font warnings cannot mask a later TeX error', async () => {
	const noisy = diagram(String.raw`\node {${String.raw`\char127`.repeat(140)}};`);
	const invalid = diagram(String.raw`\node {\undefinedMacro};`);
	await expect(renderTikzBatch([noisy, invalid], () => {})).rejects.toMatchObject({
		index: 1,
		message: expect.stringContaining('Undefined control sequence')
	});
});

test.each([6, 12])('TikZ renders %i rows of labels across multiple pipe writes', async (rows) => {
	const svg = await renderTikz(String.raw`\begin{document}
\begin{tikzpicture}
\foreach \i in {1,...,${rows}} \node at (0,\i) {Large diagram with repeated labels};
\end{tikzpicture}
\end{document}`);
	expect(svg.length).toBeGreaterThan(220_000);
	expect(() => new Resvg(svg)).not.toThrow();
});

test('TikZ batches isolate TeX definitions and stop at the failing source', async () => {
	const drawing = String.raw`\begin{document}
\begin{tikzpicture}
\foreach \i in {1,...,6} \node at (0,\i) {\diagramLabel};
\end{tikzpicture}
\end{document}`;
	const source = String.raw`\newcommand{\diagramLabel}{Large diagram with repeated labels}
${drawing}`;
	const rendered: string[] = [];
	await expect(
		renderTikzBatch([source, drawing, source], (_, svg) => rendered.push(svg))
	).rejects.toMatchObject({
		index: 1,
		message: expect.stringContaining('Undefined control sequence')
	});
	expect(rendered).toEqual([await renderTikz(source)]);
});
