---
title: Add license notices
logo: scale
---

# Add license notices

Relay credits the author of its release checklist separately from the handbook team.

Add `license` to the [[publish/policies|policy]] in `notes/publish/publish.yaml`.
Use the license and source URLs for your material.

```yaml
include: [release.md]
license:
  - include: [release.md]
    name: CC BY 4.0
    url: https://creativecommons.org/licenses/by/4.0/
    attribution: Release checklist by A. Chen
    source: https://example.com/checklist
    changes: Added a check for attachments.
  - name: CC BY-SA 4.0
    url: https://creativecommons.org/licenses/by-sa/4.0/
    attribution: Relay handbook by the Relay team
    source: https://relay.example.com
```

Twiki uses the first matching notice. Put the default notice last. Without `include`, a notice matches every file in the folder.

| File | Credit | Public |
| --- | --- | --- |
| `release.md` | A. Chen | Yes |
| `internal.md` | Relay team | No |

In `policies` mode, the top-level `include` selects files for publication. A license notice cannot grant access.

Open the release note. Check the credit below the note and in **View Markdown**.
