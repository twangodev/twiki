import { expect, test } from 'bun:test';
import { fromHtmlIsomorphic } from 'hast-util-from-html-isomorphic';
import { unified } from 'unified';
import { rehypeMath } from '../../src/lib/rehype-math';
import { renderClipboardMarkdown } from '../../tooling/lib/clipboard-markdown';

test('copies resolved note content with one title, absolute links, and original math and code', async () => {
	const tree = fromHtmlIsomorphic(
		`<h1>Note</h1>
<blockquote class="transclude"><p>Embedded <a href="/examples/idea">idea</a>.</p></blockquote>
<p><img src="/examples/diagram.svg" alt="Diagram"> and <code class="math-inline">a^2+b^2=c^2</code>.</p>
<pre><code class="language-math math-display">\\frac{1}{2}</code></pre>
<table><thead><tr><th>Key</th><th>Value</th></tr></thead><tbody><tr><td>a</td><td>1</td></tr></tbody></table>
<pre class="shiki"><code class="language-js"><span class="line">if (true) {</span>
<span class="line">  console.log(1);</span>
<span class="line">}</span></code></pre>
<pre><code class="mermaid">flowchart LR
  A --&gt; B
</code></pre>
<!-- hidden comment -->`,
		{ fragment: true }
	);
	const rendered = await unified()
		.use(rehypeMath, { output: 'html', preserveTexSource: true })
		.run(tree);
	const markdown = renderClipboardMarkdown(
		rendered,
		'Note',
		'https://notes.example.com/examples/note'
	);
	expect(markdown.match(/^# Note$/gm)).toHaveLength(1);
	expect(markdown).toContain('Source: <https://notes.example.com/examples/note>');
	expect(markdown).toContain('> Embedded [idea](https://notes.example.com/examples/idea).');
	expect(markdown).toContain('![Diagram](https://notes.example.com/examples/diagram.svg)');
	expect(markdown).toContain('$a^2+b^2=c^2$');
	expect(markdown).toContain('$$\n\\frac{1}{2}\n$$');
	expect(markdown).toContain('| Key | Value |');
	expect(markdown).toContain('```js\nif (true) {\n  console.log(1);\n}\n```');
	expect(markdown).toContain('```mermaid\nflowchart LR\n  A --> B\n```');
	expect(markdown).not.toContain('hidden comment');
});
