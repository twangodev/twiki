---
title: Export a static site
logo: file-output
---

# Export a static site

Use a static host if anyone can read every note and attachment in the handbook.
If you need sign-in, use [[publish/authentication|GitHub sign-in on Cloudflare]].

## Select the public folder

Put the home page in `notes/index.md`. Check every file in `notes/` before you make the folder public.
Keep private files outside this folder.

Use this `twiki.config.json` for the public Relay handbook. Replace the example URL with your site URL.

```json twiki-config
{
  "version": 1,
  "contentDir": "notes",
  "discovery": "filesystem",
  "publication": "public",
  "site": {
    "name": "Relay",
    "title": "Relay handbook",
    "url": "https://relay.example.com",
    "navigation": { "mode": "sections" }
  }
}
```

Twiki refuses a static export if `publication` is `private` or `policies`.

## Upload the files

Build the site from the project root.

```sh
bunx twiki build --target static
```

Upload the contents of `build/twiki/output/` to the root of your host.
The `twiki deploy` command only uploads [[publish/cloudflare|Cloudflare builds]].

Configure your host to serve HTML pages without the `.html` extension.
If you use **Files**, serve existing files first. Then apply these rewrites in order.

1. Rewrite `/<section>/files/*/__data.json` and `/<section>/files/*.html__data.json` to `/<section>/files/__data.json`. Match nested paths in both rules so the browser can load the section’s navigation data.
2. Rewrite `/<section>/files` and `/<section>/files/*` to `/_file-browser.html`.

Keep the requested URL in the browser. The file browser uses it to select the file.
Open a nested file directly to check that it loads.

Open a nested page such as `/publish/release` directly.
Check that an unknown path returns HTTP 404.

![[publish/release#Check the site]]
