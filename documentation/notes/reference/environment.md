---
title: Environment variables
logo: variable
---

# Environment variables

A build reads variables from the shell or CI job.
The Worker reads its own variables and secrets after deployment.

## Build and deployment

| Variable | When to set it |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Supply the destination account and token to the [[publish/cloudflare|upload step]]. |
| `BUILD_CACHE_KEY` | Use the same secret to [[publish/caching|save and restore an encrypted cache]]. |
| `LYCHEE` | Specify the executable for [[getting-started/check-links|link checks]] if it is outside the search path. |
| `HISTORY_WORKERS` | Set the number of Git history workers from 1 to 48. The default uses up to eight CPUs. |
| `PRERENDER_CONCURRENCY` | Set the number of pages to render at once. The default is `1`. |
| `R_CACHE_ONLY` | Set to `1` to require cached [[write/worksheets|worksheet previews]]. |
| `R_REQUIRE_PROFILE` | Set to `1` to require a verified R environment. |
| `R_RENDER_PROFILE_FILE` | Specify a different R profile file. |

For example, limit Git history processing on a small Linux runner.

```sh
HISTORY_WORKERS=2 bunx twiki build --target cloudflare
```

## Worker settings

Put nonsecret values in `cloudflare.vars` in [[reference/configuration|twiki.config.json]].
Store secrets in Cloudflare. A variable in your shell does not set a Worker secret.

| Setting | Purpose |
| --- | --- |
| `OWNER_GITHUB_ID` | Numeric GitHub account ID of the site owner |
| `GITHUB_CLIENT_ID` | Client ID of the GitHub OAuth app |
| `GITHUB_CLIENT_SECRET` | Worker secret for the OAuth app |
| `BETTER_AUTH_SECRET` | Random Worker secret of at least 32 characters |
| `MCP_ENABLED` | Set to `"false"` to disable [[publish/mcp|MCP]] on a site with sign-in. |

Twiki derives `ORIGIN`, `SITE_NAME`, and `SITE_DESCRIPTION` from the site settings.
A D1 binding named `DB` sets `AUTH_MODE` to `github`. Otherwise, the default is `none`.
See [[publish/authentication|Set up GitHub sign-in]].

The `analytics` settings control `DISABLE_ANALYTICS`, `ANALYTICS_SITE_ID`, and `ANALYTICS_ENDPOINT`.
Values in `cloudflare.vars` override generated values.
