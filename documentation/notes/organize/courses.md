---
title: Group courses and lectures
logo: graduation-cap
description: Build a course homepage, a lecture table, and a catalog.
group: Manage folders
order: 5
---

# Group courses and lectures

Set `site.navigation.mode` to `"courses"`. Give each course a folder at the top of the vault. This example uses
`fa27-robotics` for a robotics course in Fall 2027.

## Build a course homepage

Save this frontmatter in `fa27-robotics/README.md` or `fa27-robotics/index.md`.

```yaml
---
title: Robotics
layout: course
term: Fall 2027
---
```

Give each destination a different `section` number. Twiki lists these pages
in numeric order, even in nested folders. The term is optional.

## Add a lecture table

Create `fa27-robotics/lectures/index.md`.

```yaml
---
title: Lectures
layout: lectures
section: 1
description: Build a robot that follows a line.
---
```

The homepage now links to **Lectures**. Add `sensors.md` in the same
folder as the lecture table.

```markdown
---
title: Light sensors
type: lecture
number: 3
date: 2027-09-14
tags: [sensors, calibration]
description: Measure how much light a surface reflects.
sources:
  - "Robot kit manual, page 8"
---

Measure the sensor output over black tape. Repeat the measurement over white paper.
```

Twiki supplies the heading **Lecture 3: Light sensors**. The table shows
the title, description, date, and linked topics. It skips the tag `lecture`
and tags that repeat the title.

- Use a nonnegative integer for `number`. Gaps are allowed.
- If the date is uncertain, omit `date`. Use `inferred_date` to keep an estimate outside the table.
- On ordinary course notes, Twiki shows `description` below the title and `sources` at the end.

## Set the reading order

Use these [[reference/configuration|settings]] in `site.navigation`.

| Setting | Effect |
| --- | --- |
| `"order": "index"` | The sidebar and page links follow the generated lists. Each folder stays together. |
| `"pager": "course"` | **Previous** and **Next** stop at course boundaries. |

For other folders, choose a [[organize/reading-order|reading list]] or a
[[organize/collections|collection]]. Both work with the default navigation settings.

## Build a catalog

Set `layout: catalog` in the vault's `index.md`. Twiki lists each reader's
courses below the introduction. The catalog uses the same groups as the
course switcher. It adds no links to the [[organize/find|graph]].

The default `semester` mode puts the newest term first. Use `sp`, `su`, `fa`,
or `wi` before the two-digit year. Folders without a semester prefix
appear under **Other**.

To group courses by topic, set `site.navigation.grouping` in `twiki.config.json`.

```json
{
  "mode": "patterns",
  "groups": [
    { "label": "Robotics", "courses": ["fa27-robotics"] },
    { "label": "Electronics", "match": "-circuits$" }
  ],
  "fallback": "Other topics"
}
```

`courses` matches exact folder names. `match` tests a regular expression
against each folder name. Twiki uses the first matching group. To link
to the group from the course homepage, use `[[../index#Robotics]]`.
For one alphabetical list, use `{ "mode": "none" }`.

Grouping leaves URLs and [[publish/access|reader access]] unchanged.
Locked entries show the title and any lecture number. If you hide locked
outlines, readers without access do not see these entries.
