---
title: Attach a file or image
logo: paperclip
---

# Attach a file or image

Keep an image in the `assets` folder beside the note that uses it.
Give the image a name that describes its contents.

`![Three Relay builds took 4, 6, and 8 seconds.](./assets/build-times.svg)`

![Three Relay builds took 4, 6, and 8 seconds.](./assets/build-times.svg)

In Obsidian, you can also use `![[write/assets/build-times.svg|Three build times in seconds|320]]`.
The text describes the image. The last value sets the width in pixels.

## Link to a document

Use **Print / PDF** to [[getting-started/share|save the build report]] as `write/assets/report.pdf` in your vault.
Use `[[write/assets/report.pdf|Build report]]` to open the PDF.
Use `![[write/assets/report.pdf]]` to show it in the note.

Before you publish a note, [[publish/policies|check access]] to each attachment.
If the file needs credit, [[publish/licenses|add a license notice]].

## Compare a file with its note

1. Select **Files** in the sidebar.
2. Open `attachments.md`. Select **Keep file open**.
3. Open `assets/build-times.svg`. The note stays open in its own tab.
4. Select **Download** to save the chart.
