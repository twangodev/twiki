---
title: Check your links
logo: file-check
---

# Check your links

After you move a note, check the links to that note and its attachments.

Install [Lychee 0.24.2](https://github.com/lycheeverse/lychee/releases).
If the executable is outside your search path, set `LYCHEE` to its full path.

```sh
bunx twiki check --links
```

Twiki checks local destinations and reports links that use the site URL.
For a link to a note in the same vault, use a [[write/links|wikilink]].

If a link fails, open the file and line in the report.
Correct the path or restore the missing file. Run the check again.

## Check diagrams and types

For the full check, install Chromium with Playwright.

```sh
bunx playwright install --with-deps chromium
bunx twiki check
```

The full check also verifies types and diagrams.
Before you publish, [[publish/release|check the built site]].
