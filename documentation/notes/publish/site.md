---
title: Set the site name and icon
logo: panels-top-left
---

# Set the site name and icon

The sidebar shows `name`. The RSS feed uses `title`.
Edit `site` in `twiki.config.json`.

```json
{
  "name": "Relay",
  "title": "Relay handbook",
  "url": "https://relay.example.com",
  "description": "Build, test, and release Relay.",
  "author": { "name": "Relay team" },
  "navigation": {
    "mode": "sections",
    "workspace": "Handbook",
    "browse": "Browse sections",
    "find": "Find a section",
    "home": "Home",
    "all": "All sections"
  }
}
```

Set `url` to your public site address without a trailing slash.
Twiki uses it for canonical links and the source links in [[getting-started/share|copied notes]].

To follow updates, add `/index.xml` to the site address in an RSS reader.
The feed lists up to ten recently modified notes. Check `/sitemap.xml` for the full list of page URLs.

## Change the browser icon

1. Save an ICO file as `branding/relay.ico` in the project root.
2. Add `"favicon": "branding/relay.ico"` inside `site`.
3. Restart the [[getting-started/preview|development server]].
4. Open `/favicon.ico` to check the image.

Omit `favicon` to restore the Twiki icon.

## Choose the GitHub link

Twiki looks for a GitHub repository in the Git remote named `origin`.
To link another repository, set `site.repository` to its HTTPS GitHub URL.
To hide the icon, set `"repository": null` inside `site`.

## Enable Rybbit analytics

Analytics are off by default. On Cloudflare and static sites, the browser sends events directly to Rybbit.
On sites with [[publish/authentication|GitHub sign-in]], Twiki also sends the signed-in reader's GitHub username.

Add this `analytics` object at the top level of `twiki.config.json`.
Use your numeric site ID as a string and your public HTTPS API endpoint. Both values appear in the browser bundle.
Host Rybbit on a separate origin so the browser leaves site credentials out of analytics requests.

```json
{
  "analytics": { "siteId": "42", "endpoint": "https://analytics.example.com/api" }
}
```

Set `site.url` to your production origin, then rebuild and deploy.
Development mode and previews on other origins skip analytics.
If you host Rybbit yourself, allow cross-origin requests from your site to the tracking configuration, `/track`, and `/identify` endpoints.

### Migrating from the Worker proxy

Remove `DISABLE_ANALYTICS`, `ANALYTICS_SITE_ID`, and `ANALYTICS_ENDPOINT` from `cloudflare.vars`.
To keep tracking disabled, remove the `analytics` object before rebuilding.
If you enabled **First-Party Proxy** in Rybbit for Twiki, turn it off when you switch to direct delivery.
