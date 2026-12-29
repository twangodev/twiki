---
title: Note properties and layouts
logo: file-sliders
---

# Note properties and layouts

Frontmatter is the YAML between two `---` lines at the start of a note.
See [[write/properties|Add properties and tags]] for a working example.

## Note fields

| Field | Example | Effect |
| --- | --- | --- |
| `title` | `Check a release` | Names the note. If you omit the first heading, Twiki adds the title. |
| `logo` | `book-open` | Shows a [Lucide icon](https://lucide.dev/icons/) beside the heading and in navigation and listings. Use the lowercase name with hyphens. |
| `navTitle` | `Release` | Shortens the navigation label. |
| `description` | `Check the site before a release.` | Supplies the page description and the summary in a collection. |
| `tags` | `[relay, release]` | Groups notes by topic for [[organize/find|search]]. |
| `author` | `{name: Relay team, type: Organization}` | Credits a person or organization. A name alone identifies a person. |
| `created`, `modified`, `published` | `2027-04-10` | Sets a date. The publication date does not grant access. |
| `draft` | `true` | Omits the note from the compiled pages. Use [[publish/policies|publication rules]] for access control. |

Twiki also accepts `tag` for `tags`, `publishDate` for `published`, and `lastmod`, `updated`, or `last-modified` for `modified`.

Use a [[write/links|link label]] to change the text of a link.
The `aliases` field does not redirect an old URL.

## Folder fields

| Field | Where to put it | Effect |
| --- | --- | --- |
| `navOrder: links` | `index.md` or `README.md` | Follows the first link in each item of a [[organize/reading-order|reading list]]. |
| `layout: collection` | `index.md` | Builds a [[organize/collections|list of notes and subfolders]]. |
| `order` | Child note or index | Sets the numeric sort order. |
| `group` | Child note or index | Groups entries under one heading. |
| `number` | Child note or index | Adds a number to the label. Quote a value such as `"2.10"` to keep the zero. |

The [[organize/courses|course guide]] covers the other layouts and the fields for numbered lectures.
