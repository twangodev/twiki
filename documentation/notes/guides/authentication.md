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

Use `license.include` to show the attribution for a collection within a course,
such as `["textbook/*.md"]`. It accepts the same relative path patterns as the
publication rules. An omitted `license.include` gives the entire course the
license notice. The license settings do not grant public access.

Set `showLockedOutlines` to `false` to omit private note titles, outlines, and
filenames from public navigation, the file browser, and search. Review links and
text written directly in public notes when they refer to private material.

A `DB` D1 binding enables GitHub authentication. Supply the owner GitHub ID and client ID through Worker variables, configure the GitHub application's callback for your site origin, and provide `GITHUB_CLIENT_SECRET` and a `BETTER_AUTH_SECRET` of at least 32 characters through Cloudflare. The GitHub callback URL is `https://your-domain/api/auth/callback/github`. Apply the shipped database migrations before serving authentication traffic.

The owner can manage GitHub readers at `/admin/access`. **All courses** includes
future offerings. **Specific courses** grants access to the notes and files of
the selected offerings, alongside the public catalog. When renaming a course
directory, update its grants to the new slug in the access page.

Without a `DB` binding, Twiki disables authentication and private assets remain unavailable. Public documentation, including this site, does not need a database or account controls.

Static hosts cannot enforce private access. See [[guides/static-hosting|Static hosting]] and [[reference/configuration|Configuration reference]].
