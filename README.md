# Consistent Attachments and Links

[![Release](https://img.shields.io/github/v/release/dy-sh/obsidian-consistent-attachments-and-links)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases) [![Downloads](https://img.shields.io/github/downloads/dy-sh/obsidian-consistent-attachments-and-links/total)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases)

A plugin for [Obsidian](https://obsidian.md/) that keeps attachments next to their notes and links valid.

- Move a note, and its attachments move with it.
- Rename or move a file, and every link to it is updated.
- Delete a note, and the attachments that nothing else uses are deleted too.
- Check the whole vault for broken links, misplaced attachments and names that do not work on other systems, and fix them.
- Convert a vault to standard Markdown links with relative paths, so it also works in other editors and on GitHub.

![The consistency report](images/report.png)

> [!WARNING]
> The plugin moves, renames and deletes files. Back up your vault before you use it.

## Installation

Open `Settings → Community plugins → Browse`, search for `Consistent Attachments and Links`, install it and enable it. The plugin works on desktop and mobile and needs Obsidian 1.6.7 or later. It does not need any other plugin.

## Getting started

Settings that move or delete files by themselves are off at first. For a vault where every note keeps its attachments nearby:

1. In `Settings → Files and links`, set `Default location for new attachments` to `In subfolder under current folder`. The plugin puts attachments where this setting says.
2. In the same place, set `New link format` to `Relative path to file` and turn `Use [[Wikilinks]]` off. This is optional, and it makes links work outside Obsidian.
3. In the settings of the plugin, turn on `Move attachments with note` and, if you want, `Delete unused attachments with note`.
4. For a vault that already has notes, make a backup and run `Reorganize vault`.

## Moving, renaming and deleting

This happens by itself, when you move, rename or delete notes in Obsidian.

- **Moving a note** moves the attachments that only this note uses and that are in its folder or in its attachment folder. An attachment that another note, a canvas or a base uses stays where it is, and the link to it is updated.
- **Links** are updated without a question, in notes, properties and canvases. A relative link stays relative, and a wikilink stays a wikilink.
- **HTML, bases and plain properties**: paths in `<img src="image.png">`, `cover: image.png` and `file.inFolder("Folder")` are updated when you rename or move the file. The plugin itself leaves such files in place when it collects attachments or moves them with a note.
- **Code blocks**, `srcset`, styles and references such as `[id]: image.png`: the plugin does not change paths there, so it leaves the files in place too. If you move such a file yourself, correct the path.
- **Folders with `#` in the name**: Obsidian takes what follows a `#` for a heading. When another file has the same name, a link to a file in such a folder may not work, so it is better not to use `#` in names. `Fix incompatible names` finds them.
- **A file is never replaced.** When the destination has another file with the same name, the moved one gets a new name.
- **Deleting a note** deletes only the attachments that no other note, canvas or base uses. They go where Obsidian is set to put deleted files.
- **Folders** that attachments or a deleted note left empty are deleted, unless you choose to keep them.

Moving files outside Obsidian, for example in Explorer or Finder, does not trigger any of this.

## Commands

| Command | What it does |
| --- | --- |
| `Check vault consistency` | Writes a report and changes nothing else |
| `Fix broken links` | Finds the files that broken links may have meant, by name, alias or title, and lets you choose |
| `Fix incompatible names` | Renames files with names that do not work on every system or in links, that are too long for some systems, or that differ only in letter case. Shows the list first |
| `Collect attachments in current note`, `in current folder`, `in entire vault` | Moves attachments to the folders where they belong. For a folder or the vault, shows the list first |
| `Move attachment to proper folder` | Does the same for the attachment that is open |
| `Replace all wikilinks with Markdown links` | `[[note]]` becomes `[note](note.md)` |
| `Replace all wiki embeds with Markdown embeds` | `![[image.png]]` becomes `![](image.png)` |
| `Replace all Markdown links with wikilinks`, `Replace all Markdown embeds with wiki embeds` | The way back. Links that a wikilink cannot express, such as those with a title, stay |
| `Convert all link paths to relative`, `Convert all embed paths to relative` | Paths are written from the folder of the note |
| `Delete unused attachments` | Lists the attachments that nothing uses, and deletes those that you select |
| `Delete empty folders` | Deletes empty folders. Never looks into hidden ones, such as `.git` |
| `Reorganize vault` | All of the conversions, then collecting, then deleting empty folders |

The commands that convert links also exist for the current note only. For the whole vault they ask first. The commands for attachments are in the context menu of files and folders too.

![Fixing broken links](images/fix-broken-links.png)

### The report

`Check vault consistency` writes the note `consistency-report.md` with these sections:

- **Bad links**, **Bad embeds**, **Bad frontmatter links**: the path does not lead to the file, or the heading, block or view does not exist. Obsidian finds a file by its name even when the path is wrong, but other programs do not, so such links are listed too.
- **Wiki links**, **Wiki embeds**: links that only Obsidian understands.
- **Misplaced attachments**: what `Collect attachments` would move.
- **Incompatible names**: what `Fix incompatible names` would rename. It also names files that Obsidian hides, because on disk their names differ from another name only in the form of Unicode characters. Rename those outside Obsidian.

Each section lists up to 1,000 links.

## Settings

### Moving and renaming

- `Move attachments with note` (off)
- `Update links` (on). When it is off, Obsidian updates links by its own setting.
- `Update link text on rename` (on): when `[Old name](Old name.md)` repeats the name of a renamed note, its text changes too.
- `Delete duplicate attachments on move` (off): when the destination already has an identical file with the same name, that file is used.

### Deleting

- `Delete unused attachments with note` (off): when you delete a note in this Obsidian. When a sync or another program deletes it, the attachments stay
- `Ask before deleting attachments` (off): shows the list of the unused attachments first
- `Empty folder behavior`: keep, delete, or delete with empty parents (default)

### Collecting attachments

- `Collect attachments automatically` (off): after you edit a note. Changes that a sync brings do not count
- `Attachment used by several notes`: skip, move, copy, ask, or stop. There is one setting for collecting and one for `Move attachment to proper folder`.
- `Shared attachment folders`: attachments there belong to all notes. They are never collected, moved or deleted with a note, and the report does not call them misplaced.
- `Attachments that are never collected`
- `Folders that count as one attachment`: for example, `*_files` for saved web pages, whose files must stay together

### Scope

- `Include paths` and `Exclude paths`: one entry per line, which is a path (`Archive/2020`), a glob (`*.pdf`, `Templates/**/*.md`) or a regular expression (`/\.tmp$/`)
- `Notes that are attachments`: by default `.excalidraw.md`. Such files move like attachments, and the plugin does not convert the links in them.
- `Consistency report`: the path of the report

<!-- Links in old issues and forum posts lead to this heading. -->
<h2 id="attachment-subfolder-setting">Attachment subfolder</h2>

Since version 3.0.0 the plugin uses the setting of Obsidian itself: `Settings → Files and links → Default location for new attachments`.

## Upgrading from versions 4.0.0 to 6.0.0

Those versions removed most of the features. They are back, and no other plugin is needed.

- While the plugin `Advanced Rename and Delete Handler` is enabled, moves and deletions are left to it, so that they are not handled twice. Disable it to let this plugin do the work.
- Check the settings after the upgrade, because those versions removed some of them.

## Problems and ideas

Please [open an issue](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/issues). To change the code, see [CONTRIBUTING](CONTRIBUTING.md). All versions are described in the [CHANGELOG](CHANGELOG.md).

## License

[MIT](LICENSE) © [Dmitry Savosh](https://github.com/dy-sh/)
