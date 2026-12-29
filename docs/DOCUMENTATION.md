# Maintain the documentation

Edit the [documentation vault](../documentation/notes/index.md).
The [site configuration](../documentation/twiki.config.json) publishes it at https://twiki.twango.dev.

## Add a task

1. Put the guide in Start, Write, Organize, or Publish. Keep lookups in Reference.
2. Name the task with a verb. Start with the reason to use the feature.
3. Show the smallest useful example in the Relay handbook. Put the result directly below it.
4. Use the feature on the page when possible. For the full body, point readers to **View Markdown**.
5. Link the guide where a reader needs it. Add it to the section's reading list.

[Organize](../documentation/notes/organize/index.md) uses a collection. Set the child note's
`description`, `group`, and `order` instead of adding a list. Include a link from another note.
Keep course examples in the [course guide](../documentation/notes/organize/courses.md).

Apply [ASD-STE100 writing principles](https://www.asd-ste100.org/assets/files/ASD-STE100_ISSUE9.pdf#page=87).
Use the same name for the same thing. Put conditions first. Give one instruction per sentence.
Keep instructions to 20 words or fewer. Use the exact labels that readers see.

## Update the reference

Edit [CLI definitions](../cli/commands.ts) or the [project schema](../site/tooling/lib/project-schema.ts)
when the product changes. Edit [the generator](../tooling/docs.ts) for guide links and presentation.
Run `bun run docs:generate`. Include the updated references and schema with the change.
The generator also builds release history from the changelog. Git ignores that page.

## Check the result

Run `bun run docs:dev` to preview the site.
Use `json twiki-config` as the fence label for complete project configurations.
Run `bun run docs:check` to check those examples, generated files, and note links.
The CLI checks cover selected commands and run `init` in a temporary folder.

Build both targets from the repository root.

```sh
bun cli/twiki.ts build --project documentation --target cloudflare
bun cli/twiki.ts build --project documentation --target static
```

CI saves the Cloudflare build before static export. See [Documentation deployment](DEPLOYING.md).
Keep [the package fixture](../examples/vault/notes/index.md) separate from the documentation vault.
