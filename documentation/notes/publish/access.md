---
title: Manage reader access
logo: users-round
---

# Manage reader access

Give a Relay editor access to the `publish/` folder. The editor can read `internal.md` and the public handbook.

1. Sign in as the site owner with [[publish/authentication|GitHub]].
2. Open `/admin/access`.
3. Enter the editor’s GitHub username.
4. Select **Specific courses**.
5. Search for `publish`.
6. Select the folder.
7. Select **Add access**.

Check the account and folder under **People with access**.

| Option | What the reader can open |
| --- | --- |
| **Specific courses** | Public content and the notes and files in each selected top-level folder |
| **All courses** | The entire site, including future folders |

## Change access

If you rename a folder, select **Edit** for each affected reader.
Select the new folder. Select **Save access**.

To remove access, select **Revoke**. Confirm the change. Twiki signs the reader out of all sessions.
This also stops new requests from the reader’s [[publish/mcp|connected apps]].
