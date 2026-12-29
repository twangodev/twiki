---
title: Plan a reading order
logo: list-ordered
description: Use one list for Obsidian, the sidebar, and the Previous and Next links.
group: Guide readers
order: 1
---

# Plan a reading order

Use one list to set the order of the sidebar and the **Previous** and **Next** links.
Add `navOrder: links` to the folder's `index.md` or `README.md`.

```markdown
---
title: Write
navTitle: Write
navOrder: links
---

- [[write/links|Link to a note or heading]]
- [[write/reuse|Reuse a section]]
```

Open [[write/index|Write]]. Select the first guide. Its **Next** link opens
[[write/reuse|Reuse a section]].

## Choose which links set the order

- Start each top-level bullet or numbered item with a wikilink to a note in the same folder.
- To place a subfolder, link to its `index.md` or `README.md`.
- Put extra links after the first link. They do not affect the order.

Twiki uses the first occurrence of each note. It skips links to headings,
attachments, and notes outside the folder. If you omit a note, Twiki
warns you and puts the note last. Only readers who can open the list get its order.

If you want new notes to appear automatically, [[organize/collections|generate a collection]].
