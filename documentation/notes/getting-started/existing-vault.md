---
title: Use an existing folder
logo: folder-open
---

# Use an existing folder

Suppose your notes are in `relay/notes/`. Install Twiki in `relay/`.
If you already have a `twiki.config.json` file, skip `init`.

```sh
bun add --dev --exact @twango/twiki
bunx twiki init
```

Set `contentDir` to the path from the project folder to your notes.

| Location of the home page | Value of `contentDir` |
| --- | --- |
| `relay/notes/index.md` | `"notes"` |
| `relay/Handbook/index.md` | `"Handbook"` |
| `relay/index.md` | `"."` |

The default `filesystem` mode reads files even if you have not added them to Git.
Use [[organize/git|Git discovery]] to include only tracked files.

> [!warning] Check the folder before you publish
> With `"contentDir": "."`, other files in the project can appear in **Files**.
> Keep private material outside the public folder or [[publish/policies|publish selected files]].

If your folder has no `index.md`, create one with a [[write/links|link to an existing note]].
Then [[getting-started/preview|preview the site]].
