---
title: Write connected notes
---

# Write connected notes

Use ordinary Markdown with Obsidian wikilinks. Give each note a descriptive title in frontmatter or its first heading.

```markdown
---
title: My first note
tags: [example]
sources:
  - "https://example.org/reference"
  - "[[another-note]]"
---

# My first note

See [[another-note|a related idea]].

![[another-note#A section]]
```

Wikilinks connect notes; aliases change the visible link text. Transclusions embed another note or heading. Attachments can be embedded with `![[image.png]]`. Keep attachment paths inside the vault.

Custom YAML frontmatter appears in a **Properties** panel on readable notes. Properties support text, numbers, booleans, lists and nested mappings. Standalone HTTP(S) URLs and quoted wikilinks become links. Twiki's standard page fields, such as title and tags, keep their usual presentation. Properties on published notes are visible to anyone who can read the note.

Math uses `$x^2$` inline or double-dollar fences for blocks. Mermaid diagrams use fenced `mermaid` blocks.

Twiki renders fenced `tikz` blocks as diagrams by default. Add a description after `tikz` on the opening line for image alt text. Wrap your diagram in `\begin{document}` and `\end{document}` inside the fence. The bundled renderer supports TikZ, PGFPlots, Circuitikz and tikz-cd without any configuration or system TeX installation. Use only packages bundled with TikZJax.

Diagrams follow the site theme and print on white. Use black for default ink or define navy `17324D`, pale blue `E0F2FE` and teal `087E83` with `\definecolor` for outlines, fills and accents. Twiki pairs these colors with lighter ink, dark fills and brighter accents in dark mode. Other custom colors keep their original values unless they have a matching palette entry.

Keep the block in your Markdown so you can copy the source or edit it in Obsidian. The TikZJax community plugin can preview the same fence in Obsidian. See [[examples/connected-notes|Connected notes]] for a complete example.

A home note and folder `index.md` pages make a useful map of content. Add lateral links between related pages so readers can navigate beyond the sidebar. Search and the knowledge graph use these connections.

`bunx twiki check` checks types, links, targets and diagrams. It additionally requires Lychee 0.24.2 and Playwright Chromium; install the browser with `bunx playwright install --with-deps chromium`.
