import { Resvg } from '@resvg/resvg-js';
import { expect, test } from 'bun:test';
import { renderTikz } from '../../tooling/lib/tikz';

test.each([6, 12])('TikZ renders %i rows of labels across multiple pipe writes', (rows) => {
	const svg = renderTikz(String.raw`\begin{document}
\begin{tikzpicture}
\foreach \i in {1,...,${rows}} \node at (0,\i) {Large diagram with repeated labels};
\end{tikzpicture}
\end{document}`);
	expect(svg.length).toBeGreaterThan(220_000);
	expect(() => new Resvg(svg)).not.toThrow();
});
