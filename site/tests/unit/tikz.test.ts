import { expect, test } from 'bun:test';
import { renderTikz } from '../../tooling/lib/tikz';

test('TikZ returns a complete SVG when the output exceeds the pipe buffer', () => {
	const svg = renderTikz(String.raw`\begin{document}
\begin{tikzpicture}
\foreach \i in {1,...,12} \node at (0,\i) {Large diagram with repeated labels};
\end{tikzpicture}
\end{document}`);
	expect(svg.length).toBeGreaterThan(256 * 1024);
	expect(svg.trimEnd()).toEndWith('</svg>');
});
