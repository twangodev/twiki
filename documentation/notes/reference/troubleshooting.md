---
title: Troubleshooting
logo: wrench
---

# Troubleshooting

## The home page is missing

Open `twiki.config.json`. Find `contentDir`. Check for `index.md` in [[getting-started/existing-vault|that folder]].
If you run the command from another folder, select the project with `--project`.

## A note is missing

1. Check the path and spelling with [[getting-started/check-links|the link checker]].
2. If you use [[organize/git|Git discovery]], check that Git tracks the file.
3. Check the note for `draft: true`.
4. If the note appears only in development, [[publish/policies#Check the selection|check its publication policy]].

## Search has no results

The development server has no search index.
Build the site. Try [[organize/find|a search]] on the built site.

## Static export stops

Static export requires `"publication": "public"`.
If the vault has private files, move them outside the [[publish/static-hosting|public folder]] or use [[publish/cloudflare|Cloudflare]].

## Deployment stops before upload

Check the `cloudflare` object and the [[reference/environment|deployment credentials]].
If the domains differ, compare every route with the [[publish/cloudflare#Connect the domain|Worker settings]].
Rebuild after any configuration change. The deploy command uploads the last Cloudflare build.

## A worksheet has no Read view

Install R, knitr, and the packages used by the [[write/worksheets|worksheet]] on the build machine.
If you require a verified profile, check the renderer and fonts against that profile.

## A command rejects an option

Check the [[reference/cli|command options]]. Use `--` before arguments for the underlying tool.

```sh
bunx twiki dev -- --port 5174
```
