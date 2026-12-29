---
title: Publish selected files
logo: list-filter
---

# Publish selected files

Relay publishes its home page and [[publish/release|release checklist]]. Only the team can read the internal notes.

## Select the notes

Set these fields in `twiki.config.json`.

```json twiki-config
{
  "version": 1,
  "contentDir": "notes",
  "publication": "policies",
  "showLockedOutlines": false
}
```

The root policy covers files directly in `notes/`. Each top-level folder needs its own policy to publish files.

```text
notes/
  index.md
  publish.yaml
  publish/
    release.md
    internal.md
    publish.yaml
```

In `notes/publish.yaml`, select the home page.

```yaml
include: [index.md]
```

In `notes/publish/publish.yaml`, select the checklist.

```yaml
include: [release.md]
```

If you use [[organize/git|Git discovery]], track both policy files in Git.

## Check the selection

Run the publication report from the project root. Use a path relative to `notes/`.

```sh
bunx twiki exec -- tooling/publish.ts publish
```

Check the two note entries.

```text
PRIVATE publish/internal.md — publish/publish.yaml: Not included
PUBLIC  publish/release.md — publish/publish.yaml: Included by release.md
```

Without a path, the report lists only public selections. Twiki still applies draft and file filters during the build.

> [!warning] Check what visitors can see
> By default, visitors can see locked titles, outlines, and filenames. This example hides them.
> Review links and text in public notes. They can still identify private files.

Use [[publish/authentication|GitHub sign-in]] for the team. Check both notes as a visitor and as an authorized reader.
See [[reference/publication|Publication rules]] for patterns and exclusions.
