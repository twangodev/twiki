---
title: Publication and authentication
---

# Publication and authentication

An explicit CLI project defaults to private publication. Choose a mode deliberately:

| Mode | Behavior |
| --- | --- |
| `private` | Notes are private by default. |
| `public` | Publish the vault publicly; required for static export. |
| `policies` | Resolve publication from policy files. |

For policy-based publication, put a `publish.yaml` beside the vault homepage for
root files, and one in each top-level folder for that folder's contents. Each
policy matches paths relative to its location. Git discovery requires tracked
policies. Review the rules and test the resulting public edition before deployment.

Use `license` for one attribution notice or a list of notices. Twiki uses the
first notice whose `include` patterns match the file. A notice without `include`
matches every file, so put a course-wide default last. License rules never grant
public access.

```yaml
include: [README.md]
license:
  - include: ["textbook/**"]
    name: CC BY 4.0
    url: https://creativecommons.org/licenses/by/4.0/
    attribution: Example textbook by A. Author
    source: https://example.org/book
    changes: Converted to Markdown.
  - include: ["lectures/**"]
    name: CC BY-SA 4.0
    url: https://creativecommons.org/licenses/by-sa/4.0/
    attribution: Lecture slides by B. Author
    source: https://example.org/slides
```

Set `showLockedOutlines` to `false` to omit private note titles, outlines, and
filenames from public navigation, the file browser, and search. Review links and
text written directly in public notes when they refer to private material.

A `DB` D1 binding enables GitHub authentication. Supply the owner GitHub ID and client ID through Worker variables, configure the GitHub application's callback for your site origin, and provide `GITHUB_CLIENT_SECRET` and a `BETTER_AUTH_SECRET` of at least 32 characters through Cloudflare. The GitHub callback URL is `https://your-domain/api/auth/callback/github`.

For new sites and upgrades, build the site and run `bunx twiki deploy --migrate`.
This applies pending D1 migrations before uploading the Worker.

If your site already uses GitHub sign-in, pause authentication while deploying
migration `0006_account_provider_identity`. It preserves existing accounts and
sessions but removes the `issuer` column required by the previous Worker.
Resume sign-in once the new Worker is live.

The owner can manage GitHub readers at `/admin/access`. **All courses** includes
future offerings. **Specific courses** grants access to the notes and files of
the selected offerings, alongside the public catalog. When renaming a course
directory, update its grants to the new slug in the access page.

Without a `DB` binding, Twiki disables authentication and private assets remain unavailable. Public documentation, including this site, does not need a database or account controls.

Static hosts cannot enforce private access. See [[guides/static-hosting|Static hosting]] and [[reference/configuration|Configuration reference]].

## Connect ChatGPT to your notes

Twiki enables its read-only MCP server by default on Cloudflare sites with GitHub
sign-in and a D1 binding named `DB`. Each reader must approve access before an
app can read their notes. Static exports and sites without authentication do
not serve MCP.

Build the site and apply the OAuth tables when you deploy.

```sh
bunx twiki build --target cloudflare
bunx twiki deploy --migrate
```

Sign in and select the plug icon (**MCP server**) at the bottom of the
sidebar. Choose **ChatGPT**, **Claude** or **Other apps** for setup instructions.

- Choose **Copy URL and open ChatGPT** to open [Plugins](https://chatgpt.com/plugins).
  Select **+ → Add custom MCP server**, enter the site name, paste the URL and
  choose **OAuth**. Under **OAuth advanced settings**, select **Dynamic Client
  Registration (DCR)**. [Create and install the plugin](https://developers.openai.com/api/docs/guides/custom-mcp-server),
  then select it with `@` in a chat.
- Choose **Open Claude** to open [Connectors](https://claude.ai/customize/connectors) with the
  site name and server URL. If the form is blank, add a custom connector and
  paste the URL. Choose **OAuth** and **Automatic registration (DCR)**.
- **Other apps** can use `https://your-domain/mcp` with Streamable HTTP,
  OAuth, dynamic client registration and PKCE.

Sign in with your usual GitHub account if prompted. Check the account and
callback domain before choosing **Allow read access**.

- `search(query)` returns up to 20 matching notes with titles, IDs and source URLs.
- `fetch(id)` returns the note's Markdown with attribution and a link for citations.

Each request uses the reader's current course access. Locked outlines and
attachment contents are excluded. The app can read private notes while the
authorizing session is active, even when the browser is closed. Signing out of
that session or removing the reader's access stops further reads. Content already
sent to the app remains subject to its data policies.

To disable MCP for the whole site, set `"MCP_ENABLED": "false"` in
`cloudflare.vars` in `twiki.config.json`, then rebuild and redeploy.
