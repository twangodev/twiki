---
title: Twiki
navOrder: links
---

# Twiki

Publish an Obsidian vault or a folder of Markdown files as a searchable website.

```tikz Twiki builds a static site or a Cloudflare Worker from Markdown notes.
\begin{document}
\definecolor{accent}{HTML}{087E83}
\begin{tikzpicture}[font=\large\sffamily, >=stealth]
  \node[anchor=east] (notes) at (-2,0) {Markdown notes};
  \node[accent, draw, rounded corners, inner sep=7pt] (twiki) at (0,0) {\textbf{Twiki}};
  \node[anchor=west] (site) at (2.5,0.55) {Static site};
  \node[anchor=west] (worker) at (2.5,-0.55) {Cloudflare Worker};
  \draw[->, thick] (notes) -- (twiki);
  \draw[->, thick] (twiki.east) -- (1.6,0) |- (site.west);
  \draw[->, thick] (1.6,0) |- (worker.west);
\end{tikzpicture}
\end{document}
```

- **[[getting-started/index|Start]]** — Preview your first note.
- **[[write/index|Write]]** — Link notes and reuse sections.
- **[[organize/index|Organize]]** — Set the reading order.
- **[[publish/index|Publish]]** — Set up hosting and access.
- **[[reference/index|Reference]]** — Find commands and settings.

> [!example]- How this page works
> Select **View Markdown** to see the code for the [[write/diagrams#Show dimensions with TikZ|TikZ diagram]].
> The five links above set the [[organize/reading-order|reading order]].

[GitHub](https://github.com/twangodev/twiki) · [npm](https://www.npmjs.com/package/@twango/twiki)
