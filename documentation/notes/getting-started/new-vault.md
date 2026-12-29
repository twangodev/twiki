---
title: Create a vault
logo: folder-plus
---

# Create a vault

Keep the handbook in `notes/`. This folder contains only the files that Twiki needs to read.

## Create the folders

```sh
mkdir -p relay/notes
cd relay
bun add --dev --exact @twango/twiki
bunx twiki init
```

Twiki creates `twiki.config.json`. It leaves an existing configuration intact.

## Select the notes folder

In `twiki.config.json`, change `contentDir` from `"."` to `"notes"`.
Keep `publication` set to `"private"` while you write.

```json twiki-config
{
  "version": 1,
  "contentDir": "notes",
  "discovery": "filesystem",
  "publication": "private",
  "site": { "name": "Relay", "title": "Relay handbook", "navigation": { "mode": "sections" } }
}
```

## Create the home page

Save this text in `notes/index.md`.

```markdown
# Relay handbook

We use this handbook to prepare each release.
```

If you use Obsidian, open `notes/` as your vault.
In the terminal, stay in `relay/` to [[getting-started/preview|preview the handbook]].
