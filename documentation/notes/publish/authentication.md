---
title: Set up GitHub sign-in
logo: key-round
---

# Set up GitHub sign-in

Use GitHub sign-in to let the Relay team read [[publish/policies|private notes]].
A public site can run without a database. Static exports cannot authenticate readers.

## Connect the Worker

1. [[publish/cloudflare#Connect the domain|Connect a custom domain]] to the Cloudflare Worker.
2. Keep `publication` set to `policies` or `private`. Sign-in does not restrict public files.
3. Set `site.url` to your site origin, such as `https://relay.example.com`.
4. Create a [D1 database](https://developers.cloudflare.com/d1/get-started/) for accounts and sessions.
5. Register a [GitHub OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) for your site.
6. Set the callback URL to your site origin followed by `/api/auth/callback/github`.

For Relay, the callback URL is `https://relay.example.com/api/auth/callback/github`.

Add these fields to the `cloudflare` object in `twiki.config.json`.
Replace the database name, database ID, numeric owner ID, and OAuth client ID with your values.

```json
{
  "d1_databases": [{
    "binding": "DB",
    "database_name": "relay-auth",
    "database_id": "<database-id>",
    "migrations_dir": "migrations"
  }],
  "vars": {
    "OWNER_GITHUB_ID": "<numeric-github-id>",
    "GITHUB_CLIENT_ID": "<oauth-client-id>"
  }
}
```

The binding name `DB` enables sign-in. Without it, the Worker serves only public content.

Store both values below as [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/). Keep them out of the configuration file.

| Secret | Value |
| --- | --- |
| `GITHUB_CLIENT_SECRET` | Client secret from the GitHub OAuth app |
| `BETTER_AUTH_SECRET` | A random secret of at least 32 characters |

## Apply migrations

Set the [[publish/cloudflare#Upload the build|Cloudflare credentials]] for deployment.

> [!warning] Upgrades from an earlier authentication schema
> If migration `0006_account_provider_identity` is pending on an active site, pause authentication before deployment.
> The migration preserves accounts and sessions. It removes the `issuer` column that the previous Worker needs.
> Resume authentication when the new Worker is live.

```sh
bunx twiki build --target cloudflare
bunx twiki deploy --migrate
```

Twiki applies pending D1 migrations before it uploads the Worker.

Open `/login`. Select **Continue with GitHub**. Use the owner account to [[publish/access|grant reader access]].
