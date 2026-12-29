---
title: Draw a diagram
logo: workflow
---

# Draw a diagram

## Show a sequence with Mermaid

Use Mermaid when the order of the steps matters.
Start a `mermaid` code block with `flowchart LR` for a left-to-right sequence.
Add the steps on the next line.

`Build --> Preview --> Publish`

```mermaid
flowchart LR
  Build --> Preview --> Publish
```

Select **Copy diagram source** to reuse the sequence.

## Show dimensions with TikZ

Use TikZ when the position or length of a line matters.
In this timeline, each unit represents one second.

`\draw[thick] (0,0) -- (6,0);`

```tikz Relay takes four seconds to build and two more seconds to check.
\begin{document}
\definecolor{accent}{HTML}{087E83}
\begin{tikzpicture}
  \draw[thick] (0,0) -- (6,0);
  \draw[accent, very thick] (4,0) -- (6,0);
  \foreach \t in {0,4,6} {
    \draw (\t,0.1) -- (\t,-0.1) node[below] {$\t$ s};
  }
  \node[above] at (2,0) {Build};
  \node[above] at (5,0) {Check};
\end{tikzpicture}
\end{document}
```

Select **View Markdown** to see the complete `tikz` code block.
Add a description after `tikz` on the opening line. Twiki uses that text as the image description.
Put the drawing between `\begin{document}` and `\end{document}`.

Twiki builds the SVG with TikZJax. The renderer includes PGFPlots, Circuitikz, and tikz-cd.
Use black for lines and `087E83` for teal accents. Twiki adjusts these colors for dark mode.
The diagram prints on white.
