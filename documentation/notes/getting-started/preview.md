---
title: Preview your first note
logo: eye
---

# Preview your first note

Run this command in the folder that contains `twiki.config.json`.

```sh
bunx twiki dev
```

Open the local address in the terminal. The Relay handbook opens at `notes/index.md`.
Edit the heading in that file. Save the file. The page now shows the new heading.

> [!warning] Keep the development server local
> The development server can show private notes. Use a [[publish/release|release check]] to see what visitors can read.

Stop the server with **Ctrl+C**.

## Choose a different folder or port

From the parent folder, select the Relay project with `--project`.
Pass the port to the development server after `--`.

```sh
bunx twiki dev --project ./relay -- --port 5174
```

Twiki writes generated files to `build/twiki/` in the project.
If you use Git, add `/build/` to the project’s `.gitignore`.

## Add a second note

Create `notes/publish/release.md` with the heading `# Check a release`.
Add this line to `notes/index.md`.

```markdown
Before each release, follow the [[publish/release|release checklist]].
```

Open the home page. Follow the [[write/links|link]] to the new note.
You can also [[getting-started/check-links|check the link]] from the terminal.
