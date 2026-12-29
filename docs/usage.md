# Use Twiki

[Create a vault](../documentation/notes/getting-started/new-vault.md) or
[use an existing folder](../documentation/notes/getting-started/existing-vault.md).
The [documentation site](https://twiki.twango.dev) uses the same Markdown files.

- [CLI commands](../documentation/notes/reference/cli.md)
- [Configuration](../documentation/notes/reference/configuration.md)
- [Environment variables](../documentation/notes/reference/environment.md)
- [Publication rules](../documentation/notes/reference/publication.md)

## Work on the engine

Run these commands from the repository root.

```sh
bun install --frozen-lockfile
bun run test
bun run check
bun cli/twiki.ts dev --project examples/vault
```

The CLI copies the engine into the project's `build/twiki/site/` directory.
It installs dependencies there from the package lockfile with lifecycle scripts disabled.
Run `bun cli/twiki.ts prepare --project examples/vault --json` to inspect the resolved paths.

Bun scripts can import `@twango/twiki/runtime` or locate the executable with `@twango/twiki/cli`.
For changes to the documentation site, follow [Maintain the documentation](DOCUMENTATION.md).
