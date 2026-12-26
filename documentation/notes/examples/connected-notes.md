---
title: Connected notes
---

# Connected notes

A note links to [[examples/index|its map of content]] and can embed part of another note:

![[examples/idea#Connections]]

Inline math: $a^2+b^2=c^2$.

```mermaid
flowchart LR
  Markdown --> Wikilinks --> Knowledge
```

The TikZ diagram shows how applying $f$ and then $g$ gives the composition $g \circ f$.

```tikz Applying f and then g gives g composed with f
\usetikzlibrary{positioning}
\begin{document}
\definecolor{diagramnavy}{HTML}{17324D}
\definecolor{diagrampaleblue}{HTML}{E0F2FE}
\definecolor{diagramteal}{HTML}{087E83}
\begin{tikzpicture}[
  node distance=14mm,
  value/.style={draw=diagramnavy, text=diagramnavy, fill=diagrampaleblue,
    rounded corners=3pt, minimum width=18mm, minimum height=8mm}
]
  \node[value] (input) {$x$};
  \node[value, right=of input] (middle) {$f(x)$};
  \node[value, right=of middle, draw=diagramteal, fill=diagramteal!10]
    (output) {$g(f(x))$};
  \draw[->, thick, diagramnavy] (input) -- node[below] {$f$} (middle);
  \draw[->, thick, diagramnavy] (middle) -- node[below] {$g$} (output);
  \draw[->, thick, diagramteal] (input) to[bend left=36]
    node[above] {$g \circ f$} (output);
\end{tikzpicture}
\end{document}
```

See [[guides/authoring|Authoring]] for the source syntax and [[examples/idea|the original idea]].
