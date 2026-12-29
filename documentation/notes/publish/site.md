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

## Enable analytics on Cloudflare

Analytics are off by default. If you enable Rybbit, Twiki can send the GitHub username of a signed-in reader.

Add this `analytics` object at the top level of `twiki.config.json`.
Use your numeric site ID as a string and your HTTPS API endpoint.

```json
{
  "analytics": { "siteId": "42", "endpoint": "https://analytics.example.com/api" }
}
```

[[publish/cloudflare|Deploy the updated Worker]]. It forwards requests from `/api/analytics`.
Static exports do not include this service.
