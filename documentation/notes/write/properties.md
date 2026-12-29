---
title: Add properties and tags
tags: [relay, release]
owner: Release team
review: "[[publish/release|Release checklist]]"
---

# Add properties and tags

Use a property to show who maintains a note. Use tags to find notes about the same topic.

Put YAML frontmatter at the start of the file.

```yaml
---
title: Add properties and tags
tags: [relay, release]
owner: Release team
review: "[[publish/release|Release checklist]]"
---
```

Select **Properties** on this page. The `owner` field names the team.
The `review` field opens the release checklist.

Quote a wikilink in YAML. A URL or a wikilink in its own field becomes a link.
Custom fields also accept numbers, true or false values, lists, and nested fields.
Anyone who can read the note can see its properties.

## Find other release notes

You can also type `#relay` in a sentence. Select #relay to browse notes with that tag.
On a built site, [[organize/find|search]] for `#relay checklist` to narrow the results.

See the [[reference/frontmatter|frontmatter reference]] for fields that control the page.
