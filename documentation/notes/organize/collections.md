---
title: Generate a collection
logo: library
description: List new notes automatically when you build the site.
group: Guide readers
order: 2
---

# Generate a collection

Use a collection when the folder changes often. Add this line to the
frontmatter of `index.md`.

```yaml
layout: collection
```

Open [[organize/index|Organize]]. Twiki lists the notes in this folder and
the indexes of its immediate subfolders. The text in `index.md` follows the list.

If you also need the list in Obsidian, use a [[organize/reading-order|reading list]] instead.

## Group and sort the entries

This note supplies its own entry on **Organize**.

```yaml
title: Generate a collection
description: List new notes automatically when you build the site.
group: Guide readers
order: 2
```

Twiki sorts entries by numeric `order`, then `number`, then label. Missing
values sort last. The sidebar and page links follow the same order.

| To change the list | Set this field on the note |
| --- | --- |
| Put related notes under one heading | `group: Guide readers` |
| Show a release number with its final zero | `number: "2.10"` |
| Shorten a label without changing the page title | `navTitle: Fixes` |

The first entry in each group sets the group's position. If only some notes
have a group, Twiki lists the rest under **Other**. A locked entry shows only
the note title when [[publish/policies|locked outlines]] are visible.

To list lectures by number, [[organize/courses|build a lecture table]].
