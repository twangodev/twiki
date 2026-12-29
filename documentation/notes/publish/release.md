---
title: Check a release
logo: clipboard-check
tags: [relay, release]
---

# Check a release

Use the Relay checklist after each build. For Cloudflare, open the [[publish/cloudflare|local Worker preview]].
For a static site, use the preview on your [[publish/static-hosting|static host]].

## Check the site

- [ ] Open the home page in a private window.
- [ ] Follow a link to a public note.
- [ ] Open an attachment from that note.

## Check restricted files

If you [[publish/policies|publish selected files]], test a private URL before you sign in.
Twiki must withhold the note body and the attachment contents.
With locked outlines enabled, visitors can still see titles and headings.

Sign in as a reader with access. Open the same files.
If access differs from the plan, check the [[publish/access|reader’s permissions]].

## Check the release

Repeat the checklist on the published site. Check the site address in **View Markdown**.
If the link points to localhost, update [[publish/site|the site URL]] and rebuild.
