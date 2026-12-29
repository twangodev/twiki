---
title: Automate deployment
logo: git-pull-request
---

# Automate deployment

The Relay team checks pull requests without deployment credentials.
Only a push to `main` can publish the handbook.

## Prepare GitHub Actions

1. [[publish/cloudflare|Connect the Worker to your domain]].
2. Commit `package.json` and `bun.lock` with the project.
3. Restrict the `production` environment to `main`.
4. Add `CLOUDFLARE_ACCOUNT_ID` as a configuration variable in `production`.
5. Add `CLOUDFLARE_API_TOKEN` as an environment secret.

Limit the token to the account and resources that the Worker needs.
Run the [[getting-started/check-links|link checks]] on pull requests.

## Publish after a merge

Save this workflow as `.github/workflows/publish.yml`.
The concurrency group lets only one deployment run at a time.

```yaml
name: Publish Relay
on:
  push:
    branches: [main]
permissions:
  contents: read
concurrency:
  group: relay-production
  cancel-in-progress: false
jobs:
  publish:
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v7
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.4.5
      - run: bun install --frozen-lockfile
      - run: bunx twiki build --target cloudflare
      - run: bunx twiki deploy
        env:
          CLOUDFLARE_ACCOUNT_ID: ${{ vars.CLOUDFLARE_ACCOUNT_ID }}
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
```

If the build fails, GitHub skips the upload step.
Only that step receives the Cloudflare credentials.

## Build both targets

Each build replaces the output link. Before a static build, archive `build/twiki/site/build/.svelte-kit` from the Cloudflare build.
Restrict access to the archive if it contains private files.
In the deployment job, run `bunx twiki prepare` at the same commit.
Restore the archive to the same path before you run `bunx twiki deploy`.

The [Twiki workflow](https://github.com/twangodev/twiki/blob/main/.github/workflows/ci.yml) shows how to transfer a verified build between jobs.
To speed up the next build, [[publish/caching|reuse the compiler cache]].
