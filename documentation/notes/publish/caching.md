---
title: Reuse the build cache
logo: database-zap
---

# Reuse the build cache

If you change one Relay note, Twiki can reuse work from the previous build.
It checks the engine, configuration, renderer, and content dependencies before it reuses each result.

## Inspect a local build

```sh
bunx twiki prepare --json
```

Find `workDir` in the output. Twiki installs its own dependencies in `build/twiki/site/` with its frozen lockfile.
Keep this directory between builds. Exclude `/build/` from Git.
For [[write/worksheets|R worksheets]], changes to the renderer or fonts can invalidate a preview.

## Share a cache between CI runs

The cache can contain private notes. Transfer only the encrypted archive.
Use a runner with `gpg` and `tar`. Store `BUILD_CACHE_KEY` as a secret for trusted jobs.
Twiki saves with `zstd` when it is installed and `tar` supports `--zstd`. Otherwise it uses gzip.
Restoring a zstd archive requires the same tools. Twiki also reads older gzip archives.

1. Use `actions/cache/restore` to retrieve `build/twiki/site/build/generated/compiler-cache.gpg`.
2. Run these commands in the project root. Supply `BUILD_CACHE_KEY` to both cache commands.

   ```sh
   bunx twiki cache restore
   bunx twiki build --target cloudflare
   bunx twiki cache save
   ```

3. If the save step reports `ready=true`, upload the archive with `actions/cache/save`.

Use a new cache key for each commit. Use a common restore prefix for earlier builds of the same project.

If the archive is missing or fails verification, Twiki builds without it.
If the secret is missing, Twiki also skips the save.
The [[publish/ci|deployment job]] still needs a complete build.

## Recover TikZ diagrams after a failed build

The compiler cache already includes [[write/diagrams|TikZ diagrams]] from successful builds.
If a build fails, you can save completed diagrams separately.
Twiki includes only verified diagrams referenced by the failed build.

1. Run `bunx twiki cache save tikz` in the failed job.
2. If the step reports `ready=true`, upload `build/twiki/site/build/generated/tikz-cache.gpg` under a separate cache key.
3. On the next run, retrieve that archive and run `bunx twiki cache restore tikz` after `bunx twiki cache restore` and before the build.

Supply `BUILD_CACHE_KEY` to both commands. Keep the failed job marked as failed.
