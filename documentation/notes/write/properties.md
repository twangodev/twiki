---
title: Add properties and tags
logo: tags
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
logo: tags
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

## Add a page logo

Choose an icon from [Lucide](https://lucide.dev/icons/) and use its name, such as
`logo: book-open`. Twiki shows it beside the title, in navigation, and in listings.
Set `logo` on a folder’s index note to give the folder a logo. Child notes keep their
own settings.

Omit `logo` to use the default layout. If the value is empty or the name is unknown,
`twiki dev`, `twiki check`, and `twiki build` warn in the terminal and keep the
default layout. The page still builds.

## Find other release notes

You can also type `#relay` in a sentence. Select #relay to browse notes with that tag.
On a built site, [[organize/find|search]] for `#relay checklist` to narrow the results.

See the [[reference/frontmatter|frontmatter reference]] for fields that control the page.
