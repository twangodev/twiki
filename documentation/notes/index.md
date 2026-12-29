---
title: Twiki
logo: house
navOrder: links
---

# Twiki

Publish an Obsidian vault or a folder of Markdown files as a searchable website.

```tikz Twiki turns an Obsidian vault or a folder of Markdown notes and attachments into a site with search, backlinks, embeds, and a graph of linked notes. Export a public static site or use a Cloudflare Worker with optional sign-in.
\begin{document}
\definecolor{ink}{HTML}{17324D}
\definecolor{muted}{HTML}{52687C}
\definecolor{teal}{HTML}{087E83}
\definecolor{mint}{HTML}{E7F3F3}
\definecolor{blue}{HTML}{086BA8}
\definecolor{sky}{HTML}{E0F2FE}
\definecolor{gold}{HTML}{FFF2BA}
\begin{tikzpicture}[
  font=\LARGE\sffamily, text=ink, line cap=round, line join=round,
  line width=1.4pt,
  title/.style={font=\LARGE\sffamily\bfseries},
  detail/.style={text=muted},
  flow/.style={teal, line width=1.85pt, rounded corners=6pt, ->, >=stealth},
  feature/.style={anchor=west, inner sep=0pt}
]
  \coordinate (vault) at (-6.24,0.6);
  \coordinate (staticSite) at (6.58,2.54);
  \coordinate (worker) at (6.58,-1.12);

  \begin{scope}[shift={(vault)}]
    \draw[teal, fill=mint, rounded corners=3pt]
      (-1.65,-1.15) -- (-1.65,0.7) -- (-0.45,0.7) -- (-0.15,0.4) -- (1.55,0.4) -- (1.55,-1.15) -- cycle;
    \begin{scope}[shift={(-0.72,0.6)}, rotate=10]
      \draw[blue, fill=white, rounded corners=2pt] (-0.7,-0.85) rectangle (0.7,1.05);
      \node[blue, title] at (-0.34,0.65) {\#};
      \draw[blue] (0,0.68) -- (0.44,0.68) (-0.42,0.23) -- (0.44,0.23) (-0.42,-0.08) -- (0.2,-0.08);
    \end{scope}
    \begin{scope}[shift={(0.72,0.55)}, rotate=-9]
      \draw[blue, fill=sky, rounded corners=2pt] (-0.8,-0.65) rectangle (0.8,0.83);
      \draw[blue, fill=gold] (0.37,0.45) circle (0.15);
      \draw[blue] (-0.8,-0.17) -- (-0.23,0.37) -- (0.19,-0.06) -- (0.41,0.13) -- (0.8,-0.25);
    \end{scope}
    \draw[teal, fill=mint, rounded corners=3pt]
      (-1.65,-1.15) -- (-1.8,0.23) -- (1.8,0.23) -- (1.65,-1.15) -- cycle;
    \begin{scope}[shift={(0,-0.46)}]
      \pgflowlevelsynccm
      \special{dvisvgm:raw <g id="obsidian-wordmark" stroke="none" transform="scale(0.583 -0.583) translate(-71.5 -12.5)">
        <path fill="\string#A079FF" d="M6.95 14.66c.64-.19 1.68-.48 2.87-.56a10.1 10.1 0 0 1-.75-4.79c.16-1.62.74-2.98 1.3-4.13l.34-.7.44-.9c.23-.49.4-.92.48-1.33.08-.4.08-.75-.02-1.09-.1-.34-.3-.7-.7-1.1a1.67 1.67 0 0 0-1.55.37L4.18 5.09c-.29.26-.48.61-.54 1L3.2 9.05a14.64 14.64 0 0 1 3.75 5.61ZM2.99 10.4l-.1.3-2.74 6.1a1.7 1.7 0 0 0 .32 1.86l4.31 4.43a8.7 8.7 0 0 0 .88-8.68 13.68 13.68 0 0 0-2.67-4.01Z"/>
        <path fill="\string#A079FF" d="m5.78 23.62.23.02c.81.02 2.19.1 3.3.3.91.17 2.72.67 4.2 1.1 1.13.34 2.3-.57 2.46-1.74.12-.85.35-1.81.76-2.7a9.3 9.3 0 0 0-2.54-4.02 5.54 5.54 0 0 0-2.9-1.31 9.47 9.47 0 0 0-4.02.47 9.7 9.7 0 0 1-1.5 7.88Z"/>
        <path fill="\string#A079FF" d="M17.45 19.4c.93-1.4 1.6-2.5 1.94-3.1a.85.85 0 0 0-.06-.93 18.2 18.2 0 0 1-2.14-3.52c-.58-1.39-.66-3.54-.67-4.58 0-.4-.12-.79-.37-1.1L12.8 1.92c0 .19-.04.38-.08.57a7.5 7.5 0 0 1-.56 1.56l-.46.96-.33.66a10.98 10.98 0 0 0-1.18 3.75 9.21 9.21 0 0 0 .85 4.7 6.66 6.66 0 0 1 3.88 1.62 9.75 9.75 0 0 1 2.53 3.66Z"/>
        <path fill="\string#000" d="M39.93 4.52c-5.98 0-10.3 3.77-10.3 8.93 0 5.15 4.32 8.92 10.3 8.92 5.96 0 10.28-3.77 10.28-8.92 0-5.16-4.32-8.93-10.28-8.93Zm0 3.5c3.6 0 6.18 2.15 6.18 5.43 0 3.27-2.58 5.42-6.18 5.42-3.61 0-6.2-2.15-6.2-5.42 0-3.28 2.59-5.43 6.2-5.43Zm15.81 12.63c.87.94 2.48 1.72 4.6 1.72 4.34 0 6.88-3 6.88-6.61 0-3.64-2.54-6.63-6.88-6.63-2.12 0-3.73.8-4.6 1.71V4.8h-3.86v17.3h3.86v-1.45Zm-.12-4.96c0-2 1.71-3.45 3.93-3.45 2.12 0 3.9 1.25 3.9 3.52s-1.78 3.5-3.9 3.5c-2.22 0-3.93-1.43-3.93-3.43v-.14ZM67.63 20c1.47 1.5 4.29 2.37 7.23 2.37 3.98 0 6.97-1.45 6.97-4.42 0-2.89-2.85-3.44-6.1-3.83-2.75-.31-3.6-.39-3.6-1.08 0-.66.87-1.07 2.51-1.07 1.98 0 3.7.6 4.85 1.67l2-2.32c-1.28-1.23-3.66-2.2-6.65-2.2-4.03 0-6.51 1.75-6.51 4.35 0 2.72 2.53 3.33 5.57 3.71 2.84.34 4.05.34 4.05 1.18 0 .8-1.06 1.14-2.8 1.14a8.24 8.24 0 0 1-5.7-2.08L67.64 20ZM83.22 8.1h3.93V4.78h-3.93v3.3Zm3.88 1.3h-3.86v12.7h3.86V9.4Zm13.18 11.25v1.45h3.86V4.8h-3.86v6.05a6.35 6.35 0 0 0-4.6-1.71c-4.34 0-6.87 2.99-6.87 6.63 0 3.62 2.53 6.6 6.87 6.6 2.12 0 3.74-.77 4.6-1.7Zm.13-4.96v.14c0 2-1.72 3.43-3.94 3.43-2.12 0-3.9-1.23-3.9-3.5s1.78-3.52 3.9-3.52c2.22 0 3.94 1.45 3.94 3.45Zm6.07-7.59h3.93V4.78h-3.93v3.3Zm3.88 1.3h-3.85v12.7h3.85V9.4Zm7.04 12.97c2.24 0 4.07-.66 5.23-1.67.65 1.2 2.2 1.93 5.02 1.4v-2.84c-1.36.29-1.64-.03-1.64-.7v-4.63c0-3.19-2.4-4.8-6.44-4.8-3.5 0-6.3 1.52-7.09 3.8l3.47.95c.39-.99 1.71-1.71 3.45-1.71 2.05 0 2.87.77 2.87 1.73v.08l-5.06.45c-3 .3-5.19 1.52-5.19 4 0 2.51 2.24 3.94 5.38 3.94Zm4.87-5.14c0 1.47-2.2 2.32-4.17 2.32-1.5 0-2.34-.44-2.34-1.26 0-.84.67-1.16 2-1.28l4.5-.45v.67Zm6.7 4.87h3.86v-6.08c0-2.19 1.2-3.47 3.3-3.47 1.98 0 3.01 1.3 3.01 3.45v6.1H143v-7.23c0-3.52-2.24-5.74-5.54-5.74a6.3 6.3 0 0 0-4.63 1.8V9.4h-3.86v12.7Z"/>
      </g>}
    \end{scope}
    \node[title] at (0,-1.84) {Your notes};
    \node[detail] at (0,-2.6) {Markdown \& files};
  \end{scope}

  \draw[flow] (-4.11,0) -- (-2.9,0);
  \begin{scope}[rounded corners=6pt]
    \draw[teal, fill=mint] (-2.62,-3.19) rectangle (2.62,3.19);
    \draw[teal, fill=white] (-2.62,-3.19) rectangle (2.62,1.93);
  \end{scope}
  \foreach \x in {-2.12,-1.82,-1.52} \fill[teal] (\x,2.55) circle (0.075);
  \node[title, teal] at (0,2.55) {Twiki};

  \tikzset{
    Search/.pic={
      \draw (-0.07,0.07) circle (0.25) (0.1,-0.11) -- (0.34,-0.35);
    },
    Backlinks/.pic={
      \draw (-0.11,0.32) -- (-0.37,0.06) -- (-0.11,-0.2);
      \draw (-0.37,0.06) -- (0.06,0.06) arc (90:-40:0.26);
    },
    Embeds/.pic={
      \draw[rounded corners=1.5pt, fill=mint] (-0.38,-0.16) rectangle (0.14,0.3);
      \draw[rounded corners=1.5pt, fill=white] (-0.19,-0.33) rectangle (0.34,0.13);
    },
    Graph/.pic={
      \draw (-0.32,-0.3) -- (-0.09,0.07) -- (0.34,-0.11) (-0.09,0.07) -- (-0.38,0.32);
      \foreach \point in {(-0.32,-0.3),(-0.09,0.07),(0.34,-0.11),(-0.38,0.32)}
        \draw[fill=mint] \point circle (0.105);
    }
  }
  \foreach \name/\y in {Search/1.25,Backlinks/0.04,Embeds/-1.17,Graph/-2.38} {
    \pic[teal] at (-1.64,\y) {\name};
    \node[feature] at (-0.91,\y) {\name};
  }

  \foreach \target in {staticSite,worker}
    \draw[flow] (2.62,0) -- (3.58,0) |- ([xshift=-1.3cm]\target);

  \begin{scope}[shift={(staticSite)}]
    \draw[blue, fill=sky] (0,0) circle (0.61);
    \draw[blue] (0,0) ellipse (0.27 and 0.61) (-0.61,0) -- (0.61,0);
    \draw[blue, fill=white] (0.24,-0.12) -- (0.43,-0.76) -- (0.58,-0.48) -- (0.88,-0.39) -- cycle;
    \node[title] at (0,-1.26) {Static site};
    \node[detail] at (0,-2.02) {Public pages};
  \end{scope}

  \begin{scope}[shift={(worker)}]
    \begin{scope}
      \pgflowlevelsynccm
      \special{dvisvgm:raw <g id="cloudflare-workers" stroke="none" transform="scale(0.162 -0.162) translate(-128 -115.5)">
        <defs>
          <linearGradient x1="0.5" y1="1" x2="0.257" y2="0.087" id="cfWorkersLinearGradient-1">
            <stop stop-color="\string#EB6F07" offset="0"/>
            <stop stop-color="\string#FAB743" offset="1"/>
          </linearGradient>
          <linearGradient x1="0.81" y1="0.837" x2="0.405" y2="0.295" id="cfWorkersLinearGradient-2">
            <stop stop-color="\string#D96504" offset="0"/>
            <stop stop-color="\string#D96504" stop-opacity="0" offset="1"/>
          </linearGradient>
          <linearGradient x1="0.42" y1="0.087" x2="0.84" y2="0.799" id="cfWorkersLinearGradient-3">
            <stop stop-color="\string#EB6F07" offset="0"/>
            <stop stop-color="\string#EB720A" stop-opacity="0" offset="1"/>
          </linearGradient>
          <linearGradient x1="0.5" y1="1" x2="0.257" y2="0.087" id="cfWorkersLinearGradient-4">
            <stop stop-color="\string#EE6F05" offset="0"/>
            <stop stop-color="\string#FAB743" offset="1"/>
          </linearGradient>
          <linearGradient x1="-0.332" y1="1" x2="0.917" y2="0" id="cfWorkersLinearGradient-5">
            <stop stop-color="\string#D96504" stop-opacity="0.8" offset="0"/>
            <stop stop-color="\string#D96504" stop-opacity="0.2" offset="0.498"/>
            <stop stop-color="\string#D96504" stop-opacity="0" offset="1"/>
          </linearGradient>
          <linearGradient x1="0.5" y1="1" x2="0.257" y2="0.087" id="cfWorkersLinearGradient-6">
            <stop stop-color="\string#FFA95F" offset="0"/>
            <stop stop-color="\string#FFEBC8" offset="1"/>
          </linearGradient>
          <linearGradient x1="0.081" y1="0.011" x2="0.965" y2="0.488" id="cfWorkersLinearGradient-7">
            <stop stop-color="\string#FFFFFF" stop-opacity="0.5" offset="0"/>
            <stop stop-color="\string#FFFFFF" stop-opacity="0.1" offset="1"/>
          </linearGradient>
          <linearGradient x1="-0.137" y1="1.042" x2="1" y2="0.462" id="cfWorkersLinearGradient-8">
            <stop stop-color="\string#FFFFFF" stop-opacity="0.5" offset="0"/>
            <stop stop-color="\string#FFFFFF" stop-opacity="0.1" offset="1"/>
          </linearGradient>
        </defs>
        <g>
          <path d="M65.820799,3.32378893 L95.981106,57.7354448 L68.2828649,107.592279 C65.5870161,112.433115 65.5870161,118.324009 68.2828649,123.164845 L95.981106,173.144783 L65.820799,227.556439 C60.1456908,224.742882 55.433019,220.308687 52.2794367,214.815248 L4.26915217,131.412766 C-1.42305072,121.503054 -1.42305072,109.315622 4.26915217,99.4059097 L52.2794367,16.0034282 C55.4425502,10.5327862 60.1542813,6.1208924 65.820799,3.32378893 Z" fill="url(\string#cfWorkersLinearGradient-1)"/>
          <path d="M68.2828649,107.65383 C65.609809,112.478677 65.609809,118.339998 68.2828649,123.164845 L95.981106,173.144783 L65.820799,227.556439 C60.1456908,224.742882 55.433019,220.308687 52.2794367,214.815248 L4.26915217,131.412766 C0.452950062,124.82674 21.8113715,116.948129 68.2828649,107.715382 L68.2828649,107.65383 Z" fill="url(\string#cfWorkersLinearGradient-2)" opacity="0.7"/>
          <path d="M68.8983814,8.8018855 L95.981106,57.7354448 L91.4878358,65.5525039 L67.6057968,25.1130719 C60.7120124,13.8491205 50.1866807,19.696527 37.0146283,42.4706363 L38.984281,39.0852958 L52.2794367,16.0034282 C55.4097226,10.5506927 60.0766443,6.14066572 65.6976958,3.32378893 L68.8368297,8.8018855 L68.8983814,8.8018855 Z" fill="url(\string#cfWorkersLinearGradient-3)" opacity="0.5"/>
          <path d="M203.696488,16.0034282 L251.706773,99.4059097 C257.431076,109.254173 257.431076,121.564503 251.706773,131.412766 L203.696488,214.815248 C197.982679,224.711861 187.425867,230.811352 175.998247,230.818676 L127.987962,230.818676 L187.69306,123.164845 C190.366116,118.339998 190.366116,112.478677 187.69306,107.65383 L127.987962,0 L175.998247,0 C187.425867,0.00732404312 197.982679,6.10681526 203.696488,16.0034282 L203.696488,16.0034282 Z" fill="url(\string#cfWorkersLinearGradient-4)"/>
          <path d="M173.536181,230.449366 L126.141413,230.880227 L183.507548,122.672432 C186.111867,117.786429 186.111867,111.924318 183.507548,107.038314 L126.141413,0 L136.974503,0 L197.172013,106.545901 C200.074507,111.667339 200.051094,117.942106 197.110462,123.041742 C184.154772,145.558461 171.290373,168.127584 158.517579,190.748554 C146.822766,211.306804 151.870001,224.540408 173.536181,230.449366 L173.536181,230.449366 Z" fill="url(\string#cfWorkersLinearGradient-5)"/>
          <path d="M79.9776778,230.818676 C75.0535461,230.818676 70.1294143,229.649195 65.820799,227.556439 L125.033483,120.764331 C126.880033,117.440542 126.880033,113.378134 125.033483,110.054345 L65.820799,3.32378893 C70.2222355,1.14434147 75.066203,0.00706214019 79.9776778,0 L127.987962,0 L187.69306,107.65383 C190.366116,112.478677 190.366116,118.339998 187.69306,123.164845 L127.987962,230.818676 L79.9776778,230.818676 Z" fill="url(\string#cfWorkersLinearGradient-6)"/>
          <path d="M183.507548,110.054345 L122.448314,0 L127.987962,0 L187.69306,107.65383 C190.366116,112.478677 190.366116,118.339998 187.69306,123.164845 L127.987962,230.818676 L122.448314,230.818676 L183.507548,120.764331 C185.354097,117.440542 185.354097,113.378134 183.507548,110.054345 Z" fill="url(\string#cfWorkersLinearGradient-7)" opacity="0.6"/>
          <path d="M125.033483,110.054345 L65.820799,3.32378893 C67.6673485,2.33896258 69.8832077,1.60034282 71.9759637,0.98482635 C85.0249129,24.4360038 104.290578,60.0128557 129.834512,107.65383 C132.507568,112.478677 132.507568,118.339998 129.834512,123.164845 L71.052689,229.587643 C68.959933,228.972126 67.8520034,228.541265 65.8823507,227.61799 L124.971932,120.825883 C126.818481,117.502094 126.818481,113.439685 124.971932,110.115896 L125.033483,110.054345 Z" fill="url(\string#cfWorkersLinearGradient-8)" opacity="0.6"/>
        </g>
      </g>}
    \end{scope}
    \node[title] at (0,-1.17) {Cloudflare Worker};
    \node[detail] at (0,-1.93) {Optional sign-in};
  \end{scope}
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
