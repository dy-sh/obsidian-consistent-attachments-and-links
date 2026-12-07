# Start here

> [!WARNING] Deprecated: install Vault Caretaker instead
>
> [Vault Caretaker](https://community.obsidian.md/plugins/vault-caretaker) replaces this plugin: it checks everything this vault walks through as you edit, and offers to import this plugin's settings. Everything below still works, so this vault stays a tour of what moves across. The [README](https://github.com/dy-sh/obsidian-consistent-attachments-and-links#moving-to-vault-caretaker) maps each command.

Welcome to the [Consistent Attachments and Links](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/) demo vault. This plugin audits a vault for what breaks outside Obsidian, and it does three things:

- **Check Vault Consistency** reports, changing nothing, every link whose written path does not itself lead to its target, every attachment sitting outside its note's attachment folder, and every name a platform you sync to would reject - see [03 Check vault consistency](<./03 Check vault consistency.md>).
- **Fix Broken Links** suggests, with its evidence, the file each broken link most likely meant, and repairs the link's path when you click - see [09 Fix broken links](<./09 Fix broken links.md>).
- **Fix Incompatible Paths** repairs those names - see [08 Keep paths valid on every platform](<./08 Keep paths valid on every platform.md>).

> [!IMPORTANT] Renaming and deleting moved out
>
> Since 4.0.0 this plugin no longer handles renames and deletions. [Advanced Rename and Delete Handler](https://obsidian.md/plugins?id=advanced-rename-and-delete-handler) owns those for the whole vault — this plugin requires it and loads nothing without it, so this vault installs it for you on first open. Turn on its rename and delete handling to keep attachments traveling with their note and links rewritten when you move, rename or delete one.

<!-- Separates the callouts; without it markdownlint reads them as one blockquote. -->

> [!NOTE] Other features moved out
>
> Collecting attachments, link conversion, `Delete Empty Folders` and `Reorganize Vault` moved to other plugins or were retired. [07 Commands](<./07 Commands.md>) says where each one went, under **Commands that moved**.

<!-- Separates the callouts; without it markdownlint reads them as one blockquote. -->

> [!WARNING] Back up real vaults first
>
> Because the plugin can rename files across your vault, always back up a real vault before running its bulk commands. This throwaway demo vault is safe to experiment in.

## Your first two minutes

1. Open [Source note](<./Materials/03 Check vault consistency/Source note.md>). It references **Shared target**, an ordinary note, and **Diagram.excalidraw**, which is Markdown on disk but is really a drawing — and the plugin treats those two very differently.
2. Press the **Check Vault Consistency** button below. It changes nothing; it just writes a report of what a reader outside Obsidian would trip over.
3. Read that report - the drawing is listed under **Misplaced attachments** and the ordinary note is not - then see why in [03 Check vault consistency](<./03 Check vault consistency.md>).

Then work down the list below. The bulk commands all have buttons - most usefully the read-only **Check Vault Consistency**, which is worth pressing before and after anything else so you can see exactly what changed:

```code-button
---
caption: Check Vault Consistency (read-only)
---
await require('/demoSetup.ts').runConsistencyCheck(app);
```

Manual equivalent: run **Check Vault Consistency** from the Command Palette.

## Features

- [01 Collect attachments into the note's folder](<./01 Collect attachments into the note's folder.md>)
- [03 Check vault consistency](<./03 Check vault consistency.md>)
- [05 Settings](<./05 Settings.md>)
- [06 Recommended Obsidian settings](<./06 Recommended Obsidian settings.md>)
- [07 Commands](<./07 Commands.md>)
- [08 Keep paths valid on every platform](<./08 Keep paths valid on every platform.md>)
- [09 Fix broken links](<./09 Fix broken links.md>)

The numbering has two gaps. **02 Links stay valid on rename and move** went to `Advanced Rename and Delete Handler` with the rest of the rename handling. **04 Reorganize and convert links** went when its subject did: link conversion left for `Better Markdown Links`, and the `Reorganize vault` command it walked through was retired once all it still ran was **Fix Incompatible Paths** - its one surviving section, about `Excalidraw` drawings, now lives in [03 Check vault consistency](<./03 Check vault consistency.md>). The remaining notes keep their numbers so links already pointing at them still resolve.

## Materials

`Materials/` holds the notes and attachments the walkthroughs operate on, one folder per note that needs them — `Materials/03 Check vault consistency/` belongs to [03 Check vault consistency](<./03 Check vault consistency.md>). You never have to open it directly; each note links to what it needs. The repair walkthrough renames files, so expect the contents to change as you follow it — that is the point.
