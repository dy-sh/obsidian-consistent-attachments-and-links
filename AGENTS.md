# AGENTS.md

An Obsidian plugin. Users trust it with files that they cannot replace, so not losing data comes before everything else.

## Rules

- The only packages are the ones in `devDependencies`: `obsidian` for types, and the tools. Do not add runtime dependencies or libraries of helpers for Obsidian.
- Everything that renames files or edits links runs in `Context.enqueue`. Obsidian updates links by remembered positions without checking the text, so an edit at the same moment garbles notes. `test/obsidian/moving.test.ts` has a test for it.
- To notice moves, wrap `runAsyncLinkUpdate` and `vault.rename`, not `fileManager.renameFile`: dragging and `Move file to...` do not call it. `test/obsidian/interface.test.ts` moves files the way users do.
- A sync looks like a user: it deletes a note that was moved on another device and brings it back later, and Obsidian reports what it writes as edits. So act only on deletions that go through `fileManager.trashFile` and on edits that follow the user's input.
- Edit links only through `editRefs`, which checks the text before it writes.
- Move and delete files with `Context.move` and `Context.trash`: they try again while another program holds the file. Never replace a file. When it is unclear whether an attachment is used, keep it.
- Ask `getSourcePaths` who uses a file. `metadataCache.resolvedLinks` alone misses canvases in older versions of Obsidian.
- Keep the ids of commands (users bind keys to them) and the keys of settings. Read renamed keys in `parseSettings`.
- Do not use lookbehind in regular expressions: older iOS cannot load a plugin that has one.
- Do not archive the repository, because users would stop getting updates.

## Layout

| File | Content |
| --- | --- |
| `src/main.ts` | Commands, menus, events |
| `src/context.ts` | The queue and moving files |
| `src/file-events.ts` | What happens after a rename, a move or a deletion |
| `src/links.ts`, `src/link-text.ts` | Finding, parsing and rewriting links |
| `src/plain-paths.ts`, `src/plain-path-snapshot.ts` | Paths that are not links: HTML, properties, bases |
| `src/text-mentions.ts` | Finding names in any text, to keep the files in place |
| `src/attachments.ts`, `src/collect.ts` | Where attachments belong, and moving them there |
| `src/report.ts`, `src/broken-links.ts`, `src/names.ts`, `src/convert.ts`, `src/folders.ts`, `src/unused.ts` | One command each |
| `test/unit` | Tests without Obsidian |
| `test/obsidian` | Tests in a real Obsidian. They run `dist`, so build first: `npm run test:obsidian` does |

## Release

`npm run lint` includes the rules of the Obsidian community directory (`eslint-plugin-obsidianmd`). Update that package before a release: an error there gets the release rejected and removed from the directory. Every `eslint-disable` and `eslint-enable` comment needs a description after `--`.

1. Set the version in `package.json`, `manifest.json` and `versions.json`, and describe it in `CHANGELOG.md`.
2. Run `npm run lint`, `npm test`, `npm run test:obsidian`, and the last one again with `OBSIDIAN_BUNDLED=1`.
3. Push a tag that is the version, without `v`. The `Release` workflow publishes the files.
4. Push `manifest.json` to `master` after the release exists. Obsidian reads the version there, and then downloads the release.

TypeScript stays below 7 until `typescript-eslint` supports it.
