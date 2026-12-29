---
title: Publication rules
logo: shield-check
---

# Publication rules

Set `publication` in [[reference/configuration|twiki.config.json]].

| Value | What visitors can read |
| --- | --- |
| `private` | No note bodies or attachments. This is the CLI default. |
| `public` | All eligible notes and files. Static export requires this mode. |
| `policies` | Only the files that a policy selects. |

By default, visitors can see locked outlines and filenames.
Set `showLockedOutlines` to `false` to hide these entries.
Check text and links in public notes separately.

## Policy files

In `policies` mode, Twiki uses one `publish.yaml` per top-level folder.
The policy in the vault root covers only files at the root.
A missing policy selects no files. See the [[publish/policies|Relay folder example]].

| Key | Value | Effect |
| --- | --- | --- |
| `include` | Required list of paths or patterns | Selects matching files. An empty list selects none. |
| `exclude` | Optional list of paths or patterns | Blocks a match even if `include` selects it. |
| `license` | One notice or a list of notices | Displays the first matching notice. It does not change access. |

Write paths relative to the policy file. Use forward slashes. Quote wildcard patterns.

```yaml
include: ["*.md", "assets/**"]
exclude: [internal.md, "assets/draft-?.svg"]
```

- `*.md` matches Markdown files in this folder.
- `assets/**` matches files below `assets/`, including nested folders.
- `draft-?.svg` matches `draft-1.svg` and `draft-a.svg` in the specified folder.

## License fields

Each [[publish/licenses|notice]] requires `name`, `url`, `attribution`, and `source`.
Use HTTPS links without credentials for `url` and `source`.
Use `changes` to describe edits. Use `license.include` to limit the notice to specific paths.
