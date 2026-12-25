---
title: Group courses and sections
---

# Group courses and sections

Course grouping is a navigation setting. It does not rename folders, change note
URLs, move attachments, or grant access to content.

By default, course navigation groups semester-prefixed folders such as
`fa26-cs759` under **Fall 2026**, newest semester first. Unmatched folders appear
under **Other**. This remains the default for existing Wisconsin consumers.

## Course homepages and lecture tables

Set `layout: course` on a course’s `README.md` or `index.md`. Twiki shows the
title, the optional term, and links to pages in that folder or its subfolders
that have a numeric `section` field. Lower numbers come first. For example, a
course can link to one homework hub even if each assignment has its own folder.
Twiki puts the section’s own `description` below its link when the reader can
open that section.

```yaml
---
title: Building User Interfaces
layout: course
term: Spring 2026
---
```

Here is the entire `lectures/index.md` for the first section.

```yaml
---
title: Lectures
layout: lectures
section: 1
description: Find lectures by topic, from HTML and React to mobile apps.
---
```

A lecture in the same folder supplies its own number and title.

```markdown
---
title: Accessibility
type: lecture
number: 14
date: 2026-03-05
tags: [lecture, accessibility, wcag, assistive-technology]
description: Follow a sign-up form through a keyboard and screen reader audit.
sources:
  - "Accessibility lecture slides, Spring 2026"
---

Try submitting the form without a mouse. Can you find the field that needs fixing?
```

Twiki uses **Lecture 14: Accessibility** for the page title. Leave out the
first-level heading to let Twiki display it. The table lists the number and
linked title for each sibling lecture in numeric order. Use a nonnegative
integer for `number`. Gaps are fine.

Add a short `description` and topic `tags` to help readers choose a lecture.
Twiki turns the tags into links, skipping `lecture` and tags that repeat the title.
A confirmed `date` in `YYYY-MM-DD` format appears beside the title. If a date is
an estimate, keep it in `inferred_date` instead. The date stays blank in the
table and the lecture keeps its place.

Locked links show only the title and any lecture number. When locked outlines
are hidden, those links disappear for readers without access.

In this course, readable notes show an explicit `description` below the title
and `sources` at the bottom. Sources can be plain citations, web addresses, or
quoted wikilinks. Without a description, the note starts directly with its body.

The generated lists appear only on the site. They count as links in the graph,
follow the vault’s publication and locked outline settings, and never write
back to your Markdown. Keep links that explain how two ideas connect in the
text itself.

## Reading order

Choose either or both settings under `site.navigation` in `twiki.config.json`.

- `"pager": "course"` stops Previous and Next at the course boundaries. The
  default, `"site"`, lets readers continue into another course.
- `"order": "index"` makes the sidebar and pager follow generated course and
  lecture lists. Each folder keeps its children together. A nested section
  stays in its folder even when the course homepage links straight to it.
  The default is `"natural"`.

For other material, choose an authored guide or a generated collection per
folder. Both work independently of the two site settings.

### Follow an existing guide

To reuse a reading list in Obsidian and on the site, add `navOrder: links` to
the folder’s `index.md` or `README.md`.

```markdown
---
title: Practice midterms
navOrder: links
---

- [[midterm-fall-2024|Fall 2024]]
- [[midterm-spring-2025|Spring 2025]]
- [[midterm-fall-2025|Fall 2025]]
```

Twiki uses the first occurrence of each direct child linked at the start of a
top-level bullet or numbered item. Heading links, attachments, later links in
the item and links outside the folder do not set the order. A link to a child
folder’s `index.md` or `README.md` places that whole folder in the sequence.
Twiki warns about unlisted children and keeps them at the end in their usual
order. The list appears once, as written. Only readers who can open the guide
get its reading order.

### Generate a collection

To let Twiki build the list, give `homework/index.md` this frontmatter.

```yaml
---
title: Homework
layout: collection
section: 2
---
```

Twiki lists sibling notes and indexes one folder down. Give a child index its
own `layout: collection` to continue another level. The authored body stays on
the page. Here is an example assignment in `homework/`.

```yaml
---
title: Graph transformations and symmetry
navTitle: Graph transformations
group: Functions
number: "3.4A"
order: 7
---
```

All four navigation fields are optional. Twiki sorts by numeric `order` first,
then by `number` and finally by label. Missing values sort last. Quote identifiers
such as `"2.10"` to keep the trailing zero. Use `navTitle` for a shorter label
without changing the note’s title.

Entries with the same `group` stay together under a heading. Groups appear in
the order their first entries occur. If only some entries have a group, the
rest appear under **Other**. Locked outlines use the note title without the
collection’s private labels, groups or numbers.

The sidebar and pager follow the collection. Only give a child its own
`section` if it should also appear on the course homepage.

## Course catalog

Set `layout: catalog` on a page such as the vault’s `index.md` to list the
current reader’s courses under the same groups as the course switcher. Keep
any introduction or other Markdown on the page. From a course README, use
`[[../index#Senior Year]]` to link to a generated group on the homepage.
Keep a Markdown directory if readers need it in Obsidian. The catalog is
generated for each reader on the site and adds no links to the note graph.

## School years and other custom groups

Configure `site.navigation.grouping` in `twiki.config.json`.

```json
{
  "version": 1,
  "contentDir": "notes",
  "site": {
    "navigation": {
      "grouping": {
        "mode": "patterns",
        "groups": [
          {
            "label": "Senior Year",
            "courses": ["AP-Calculus-BC", "Biology-1"]
          },
          {
            "label": "Junior Year",
            "courses": ["AP-Calculus-AB", "AP-Statistics"]
          },
          {
            "label": "Grade 7",
            "match": "-7$"
          }
        ],
        "fallback": "Unassigned"
      }
    }
  }
}
```

- `courses` matches exact top-level course folder names, including casing.
- `match` is a regular expression tested against the folder name, not the note
  title. Anchor patterns with `^` and `$` when an exact match is intended.
- Either matcher can select a course. Groups are shown in configuration order;
  the first matching group wins, so a course appears once.
- Courses inside a group are sorted naturally by readable title. Empty groups
  are omitted, and unmatched courses appear under `fallback` at the end.
- Searching the course switcher matches group headings as well as course names.
- Explicitly matched courses can contain only an `index.md` overview; they still
  appear in their group and have an Overview link.

Use exact course lists for school years when course names do not encode the year.
No year is inferred from publication dates or course subject.

## A flat list

Set `"grouping": { "mode": "none" }` for a single alphabetical course list
without group headings. Set `mode` back to `semester` to restore semester groups.

Navigation wording and the `courses`/`sections` mode remain configurable through
`site.navigation`; see [[reference/configuration|Configuration reference]].
