# twiki

[![npm](https://img.shields.io/npm/v/%40twango%2Ftwiki)](https://www.npmjs.com/package/@twango/twiki)
[![CI](https://github.com/twangodev/twiki/actions/workflows/ci.yml/badge.svg)](https://github.com/twangodev/twiki/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/twangodev/twiki)](LICENSE)

Publish an Obsidian vault or a folder of Markdown files to Cloudflare or a static host.

Use Bun 1.4 or later and Node.js 22.12 or later.
In a folder with an `index.md` file, run these commands.

```sh
bun add --dev --exact @twango/twiki
bunx twiki init
bunx twiki dev
```

The new configuration reads the current folder and keeps publication private.
[Choose what to publish](https://twiki.twango.dev/publish/policies) before you build.

[Start](https://twiki.twango.dev/getting-started) · [Write](https://twiki.twango.dev/write) · [Organize](https://twiki.twango.dev/organize) · [Publish](https://twiki.twango.dev/publish) · [Reference](https://twiki.twango.dev/reference)
