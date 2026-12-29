---
title: Reuse a section
logo: copy
tags: [relay]
---

# Reuse a section

The Relay team uses the same checklist for each release. Embed it in each release note.

<pre><code class="language-markdown">!&lbrack;[publish/release#Check the site]]</code></pre>

![[publish/release#Check the site]]

Select **Link to original**. Update the checklist in that note.
Rebuild the site. Each release note now shows the new checklist.

## Choose how much to include

The `!` before a [[write/links|wikilink]] embeds its contents. This is a *transclusion*.
Omit the heading to include the entire note, as in `![[publish/release]]`.

For one paragraph, add a block ID such as `^path` at the end of the paragraph.
Use `[[write/links#^path|the path rule]]` to link to [[write/links#^path|the path rule]].
Add `!` to include the paragraph here.

![[write/links#^path]]
