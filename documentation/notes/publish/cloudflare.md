---
title: Deploy to Cloudflare
logo: cloud
---

# Deploy to Cloudflare

The public Relay handbook needs one Worker and a custom domain.
For private notes, configure [[publish/policies|publication rules]] and [[publish/authentication|GitHub sign-in]] before you build.

## Connect the domain

1. Create the Worker in Cloudflare.
2. Connect your custom domain to the Worker.
3. Disable the `workers.dev` address.
4. Disable preview URLs.

Use the Worker name and domain in `twiki.config.json`. List every custom domain for this Worker in `routes`.
Twiki checks these settings before upload. It cannot create or move a domain.

```json twiki-config
{
  "version": 1,
  "contentDir": "notes",
  "publication": "public",
  "site": {
    "name": "Relay",
    "title": "Relay handbook",
    "url": "https://relay.example.com",
    "navigation": { "mode": "sections" }
  },
  "cloudflare": {
    "name": "relay",
    "workers_dev": false,
    "preview_urls": false,
    "routes": [{ "pattern": "relay.example.com", "custom_domain": true }]
  }
}
```

Twiki sets the Worker entry point and asset paths.
Add resource bindings and Worker variables under `cloudflare`.

## Preview the build

```sh
bunx twiki build --target cloudflare
bunx twiki preview
```

Open `http://127.0.0.1:4173`. Follow the [[publish/release#Check the site|release checklist]].
Press **Ctrl+C** to stop the preview.

The preview runs only on your computer. To change the port, run `bunx twiki preview -- --port 4175`.

## Upload the build

Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in your shell or [[publish/ci|deployment job]].
Keep the token out of the project files.

If you changed the notes or configuration, build again before you upload.
The following command uploads the existing build.

```sh
bunx twiki deploy
```

Repeat the checks on your public domain.
