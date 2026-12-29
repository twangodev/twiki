---
title: Find notes with search and the graph
logo: search
description: Find a checklist by tag and see which notes use it.
group: Guide readers
order: 3
---

# Find notes with search and the graph

## Find a checklist by tag

On the built site, press `/` to open search. Enter this query.

```text
#relay checklist
```

The results include the release checklist. The first word filters notes by
[[write/properties|tag]]. The second searches their text.
To see all notes with that tag, enter `#relay` alone.

The development server has no search index. Twiki creates one when you build the site.

## Find notes that use the checklist

Open the [[publish/release|release guide]]. Under **Linked to this page**,
select [[write/reuse|Reuse a section]]. It embeds the checklist.

Press `Ctrl+G` or `Cmd+G` to open the graph.

- Select **Local** to see nearby notes. Clear **Two hops** to see only direct connections.
- Select **Global** to see how the folders fit together.

If a new note is missing, check the [[organize/git|file discovery settings]]
and [[publish/policies|publication rules]].
