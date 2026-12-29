---
title: Use Git and submodules
logo: git-branch
description: Include tracked notes from the project and its nested repositories.
group: Manage folders
order: 4
---

# Use Git and submodules

For a [[getting-started/existing-vault|plain folder]], keep `"discovery": "filesystem"`.
Twiki reads eligible files even if Git ignores them.

The Relay team keeps drafts outside Git. To include only tracked files,
set `discovery` in `twiki.config.json`.

```json twiki-config
{
  "version": 1,
  "contentDir": "notes",
  "discovery": "git",
  "publication": "private"
}
```

Git selects the paths. Twiki reads the files on disk, including changes you
have yet to commit. Both modes skip hidden folders, symbolic links,
`node_modules`, and `build`.

## Include a shared repository

If `notes/` contains submodules, initialize them after you clone the project.

```sh
git submodule update --init --recursive
```

From the project root, list the tracked paths.

```sh
git ls-files --recurse-submodules -- notes
```

If a note is missing, check its own repository. Track each
[[publish/policies|publication policy]] in the repository that owns it.
Twiki leaves commits and submodule pointers unchanged.

## Find the change that introduced a line

If a top-level folder is a declared Git submodule, the full site can include its file history.
In **Files**, open a text file. Select **Toggle blame** to see which commit changed each line.
Select **File history** to inspect a commit and its changes. Public builds omit this history.
