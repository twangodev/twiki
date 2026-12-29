---
title: Add a warning or a checklist
logo: message-square-exclamation-point
---

# Add a warning or a checklist

Put a warning before the step that can cause a problem. Start the callout with `> [!warning]` and a title.

> [!warning] Public release notes
> Readers can see `%%comments%%` in **View Markdown**. Remove private text before you publish the note.

For a short reminder, use `==Check the version==` to highlight ==Check the version==.

## Let readers check their work

Start each task with `- [ ]`. Use `- [x]` for a completed task.
Select a box below. Your selection leaves the source file unchanged.

- [x] Add the release date.
- [ ] Remove internal comments.
- [ ] Check the download link.

## Hide an answer until the reader is ready

Use `> [!success]- Answer` to start with the answer closed.
Use `+` instead of `-` to start with it open.

Can the team put private review notes inside a closed callout?

> [!success]- Answer
> No. Any reader can open the callout. Printed copies also show the answer.
> Keep private reviews in a [[publish/policies|restricted note]].
