# CHANGELOG

## 7.5.1

### Changed

- `Delete unused attachments with note` acts only when you delete the note in this Obsidian. A sync deletes a note also when it was only moved on another device, and its attachments could be deleted on all devices
- `Collect attachments automatically` acts only on the notes that you edit yourself, not on those that a sync writes, because their attachments may not have arrived yet

### Fixed

- links could lead to another file with the same name after a file was renamed or moved, or after paths were converted to relative ones. When Obsidian would take a path for one from the root of the vault, the plugin now writes `./note.md`
- when one of several files could not be moved, the notes that did move were left without their attachments
- one note that cannot be read, such as a file in a cloud while offline, no longer keeps other files from being renamed
- paths in HTML and properties were not updated when a folder moved into another one and kept its name
- replacing Markdown links with wikilinks broke links inside brackets, such as `[[1](scan.pdf)]`, and lost backslashes in code
- converting links in a heading broke the links that lead to this heading. Such links in headings now stay as they are
- an edit made on a line with a link around an image, while that image was being moved, could be undone
- moving very many notes at once took longer than in 7.4.0, and long commands made Obsidian stutter

## 7.5.0

### Added

- when files or folders are renamed or moved, paths that Obsidian does not update follow them: `<img src="image.png">` and other HTML, properties such as `cover: image.png`, and `file.hasLink()`, `file.inFolder()`, `file.folder` and similar in bases
- the commands `Replace all Markdown links with wikilinks` and `Replace all Markdown embeds with wiki embeds`
- the commands that convert links in the whole vault ask before they start

### Changed

- a base that a note shows is no longer collected or moved as an attachment of the note

### Fixed

- Obsidian garbles a note with a link around an image, `[![](small.png)](big.png)`, when the big image is renamed or moved. The plugin now puts the text right
- the same for links to names with `%`, such as `50% off.png`
- links through a folder with `#` in its name were broken when a note moved
- when an attachment was deleted before its note, a file with the same name in another folder could be deleted with the note
- an attachment is kept when it is used in properties that Obsidian cannot read because of a mistake in them, in a reference such as `[id]: image.png`, in an HTML comment, or with an encoded name in a card of a canvas
- `Folders that count as one attachment` are kept whole when notes are moved or deleted too, not only when attachments are collected
- a file that another program uses for a moment, such as an antivirus or a sync client, no longer stays behind: the plugin tries again
- links and headings with `)` or `%` were broken when wikilinks were replaced with Markdown links
- with two files such as `attachments/a.png` and `notes/attachments/a.png`, a link could be changed to lead to the other one
- attachment folders whose letter case differs from the setting are recognized
- the report does not replace a note that is not a report, and lists as misplaced only what collecting would move

## 7.4.0

### Added

- the command `Delete unused attachments` lists the attachments that nothing uses. Nothing in the list is selected at first
- the setting `Ask before deleting attachments`, off at first: when a note is deleted, shows which attachments would be deleted with it
- collecting in a folder or in the whole vault first shows what will be moved and where, and lets you leave some attachments out
- `Fix broken links` also finds notes by their aliases and titles
- `Fix incompatible names` and the report find names longer than 255 bytes, which Android and Linux refuse. That is about 125 Cyrillic letters

### Fixed

- an attachment that is named only in a code block, such as those of map and gallery plugins, is no longer deleted or moved with another note
- the same for an attachment that is used only in a property such as `banner: "![[image.png]]"`, as the background of a group in a canvas, through a Markdown link that Obsidian takes for a link to another file with the same name, or through a link to a name with `#`
- deleting a note no longer deletes the bases that it shows
- a drawing stays when its note was moved outside Obsidian
- `Fix broken links` changes only the chosen one of several identical links, and keeps properties readable when a name has an apostrophe

## 7.3.2

### Fixed

- an attachment that a property names without a link, such as `cover: image.png`, is no longer deleted or moved with another note that uses it, and it is not collected

## 7.3.1

### Fixed

- an attachment that another note uses in HTML, such as `<img src="image.png">`, or that a base names, is no longer deleted or moved with a note. Obsidian does not count such uses, so earlier versions took the attachment for an unused one
- collecting leaves an attachment in place when HTML or a base names it, because its path there cannot be updated

## 7.3.0

### Added

- the settings of the plugin appear in the search of the settings window, in Obsidian 1.13 and later
- a notice, shown once per vault to those who come from versions 4.0.0 to 6.0.0: the plugin does its work again and does not need other plugins

## 7.2.1

### Fixed

- the community directory rejected version 7.1.1 because of a comment in the source code, and 7.2.0 had the same comment. The features have not changed

## 7.2.0

### Added

- `Shared attachment folders`: attachments there are never collected, moved or deleted with a note, and the report does not call them misplaced. The same setting of versions 5.1.0 to 5.7.0 is picked up
- the report and `Fix incompatible names` find names in one folder that differ only in letter case, such as `Photo.png` and `photo.png`. Such files replace each other when the vault is copied to Windows or macOS
- the report names files that Obsidian does not show, because their names differ from another name only in the form of Unicode characters
- the report shows the new name that `Fix incompatible names` would give

## 7.1.1

### Fixed

- attachments did not move with a note that was dragged to another folder or moved with `Move file to...`. Only renaming worked. This was broken in 7.1.0
- attachments could be deleted when their note was moved outside Obsidian while `Delete unused attachments with note` was on
- automatic collecting never ended when the name of the attachment folder contained the time
- the links in the consistency report counted as uses of an attachment
- folder entries such as `*_files/` did not work in `Folders that count as one attachment`
- collecting moved attachments that are in `Exclude paths`
- with `Update links` off, a moved attachment that got a new name lost its link

### Changed

- paths in the settings match in any letter case

## 7.1.0

The plugin is written anew, on the API of Obsidian alone. Commands and settings stay the same.

### Added

- `Fix broken links`: finds the files that broken links may have meant, and lets you choose
- `Fix incompatible names`: renames files whose names do not work on every system or in links
- sections `Misplaced attachments` and `Incompatible names` in the consistency report, and the reason next to each bad link
- paths in settings can be globs, such as `*.pdf`
- works in Obsidian 1.6.7 and later. Version 7.0.0 needed 1.13.7

### Changed

- an attachment that several notes use stays in place when one of the notes moves
- `Delete duplicate attachments on move` deletes a file only when its content is identical. Before, a different file with the same name could be replaced
- the report lists up to 1,000 links in each section, so that a big report cannot make Obsidian crash

### Fixed

- `Delete empty folders` did not delete anything, and looked into hidden folders such as `.git`
- `Reorganize vault` deleted folders before the attachments were collected
- collecting attachments rewrote the links inside Excalidraw drawings
- a link to a view of a `.base` file was reported as bad
- `Reorganize vault` turned links in properties into Markdown links, which Obsidian does not support there
- wikilinks to attachments, such as `[[file.pdf]]`, became Markdown links without text

### Removed

- the demo vault and the command that opened it. The [README](README.md) describes the plugin now

## 7.0.0

This release restores the plugin. It is based on 3.35.5, the last version that had all of its features, and it no longer requires or suggests any other plugin.

### Restored

- moving and deleting attachments with their note, and updating links on rename and move
- collecting attachments, and `Move attachment to proper folder`
- `Reorganize vault`, `Delete empty folders`, and the commands that convert links and paths

### Fixed

- `Move attachment to proper folder` did nothing for an attachment used by exactly one note ([#160](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/issues/160))

### Changed

- while `Advanced Rename and Delete Handler` is enabled, renames and deletions are left to it, so that one change is never handled twice
- settings that versions 4.0.0 to 5.7.0 had set aside for other plugins are restored where they are still in `data.json`

### Removed

- the features added in 4.0.0 to 5.7.0: `Fix broken links`, `Fix incompatible paths`, `Undo a bulk operation` and the extra sections of the consistency report

## 4.0.0 to 6.0.0

These versions removed features of the plugin step by step, and 6.0.0 had none left. Version 7.0.0 brought them back. The [releases page](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases) describes each of these versions.

## 3.35.5

This release has 3 fixes and 1 documentation change. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Fixed

- **deps:** drop the brace-expansion file: override that breaks a clean install
- **i18n:** point the custom-token notice at the live `Custom Attachment Location` repo

### Documentation

- point plugin-directory links at community.obsidian.md

## 3.35.4

This release has 1 new feature, 1 fix and 6 documentation changes. 6 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **attachment-collector:** treat designated folders as one attachment

### Fixed

- override deepmerge-ts to clear GHSA-ggr8-5vv4-36mx

### Documentation

- **demo-vault:** unwrap the notes so Obsidian stops rendering a break per line
- **readme:** render the same in Obsidian's plugin page as on `GitHub`
- **demo-vault:** document the attachmentUnitFolderPaths setting
- record the extract-zip security override
- **demo-vault:** give the demo vault its code buttons
- add store screenshots and surface them in the README

## 3.35.3

This release has 1 new feature and 1 documentation change.

### New


### Documentation

- make the demo vault the documentation, in the standard layout

## 3.35.2

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.35.1

This release has maintenance changes only. 4 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

## 3.35.0

This release has maintenance changes only. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

## 3.34.2

This release has 1 documentation change. 3 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Documentation

- fix the demo vault download instructions

## 3.34.1

This release has 1 fix.

### Fixed

- stop endless auto-collect rename loop for already-proper attachments (re #152)

## 3.34.0

This release has 2 fixes and 1 documentation change. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Fixed

- \[BUG\] `Excalidraw` images not rendering after updating links ([#151](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/issues/151))
- \[BUG\] duplication of the context menu command ([#153](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/issues/153))

### Documentation

- demonstrate context-menu toggle and `Excalidraw` link-skip in the demo vault

## 3.33.16

This release has 1 fix. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Fixed

- \[BUG\] if disable "update link" option, the move ([#154](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/issues/154))

## 3.33.15

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.33.14

This release has 1 fix. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Fixed

- **demo-vault:** export invoke() from startup script; add Invocables folder

## 3.33.13

This release has 5 documentation changes. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Documentation

- standardize demo-vault README
- **demo-vault:** create the `Consistent Attachments and Links` demo vault
- update
- migrate to AGENTS.md

## 3.33.12

This release has maintenance changes only. 8 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

## 3.33.11

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.33.10

This release has maintenance changes only. 7 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

## 3.33.9

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.33.8

This release has maintenance changes only. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

## 3.33.7

This release has maintenance changes only. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

## 3.33.6

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.33.5

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.33.4

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.33.3

This release has 1 new feature.

### New

- safer trashing

## 3.33.2

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.33.1

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.33.0

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.32.5

This release has 1 fix. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### Fixed

- rename emptyFolderBehavior

## 3.32.4

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.32.3

This release has 1 fix. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Fixed

- handle suggestions from other windows

## 3.32.2

This release has 1 fix. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Fixed

- hide unnecessary notices re #149

## 3.32.1

This release has 1 new feature.

### New

- improve description re #144

## 3.32.0

This release has 1 new feature and 1 fix. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- reuse collect/move commands from <https://github.com/RainCat1998/obsidian-custom-attachment-location> re #146

### Fixed

- compilation

## 3.31.16

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.31.15

This release has 1 fix.

### Fixed

- handling include/exclude paths not ending with /

## 3.31.14

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.31.13

- chore: update libs
  - re #143

## 3.31.12

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.31.11

This release has maintenance changes only. 2 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

## 3.31.10

This release has 1 fix. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

### Fixed

- build

## 3.31.9

This release has maintenance changes only. 1 maintenance commit (tests, build, CI, refactoring, dependencies) is not listed.

## 3.31.8

This release has 1 other change.

### Other changes

- Minor changes

## 3.31.7

This release has 1 other change.

### Other changes

- Minor changes

## 3.31.6

This release has 1 other change.

### Other changes

- Minor changes

## 3.31.5

This release has 1 other change.

### Other changes

- Minor changes

## 3.31.4

This release has 1 other change.

### Other changes

- Minor changes

## 3.31.3

This release has 1 other change.

### Other changes

- Minor changes

## 3.31.2

This release has 1 other change.

### Other changes

- Minor changes

## 3.31.1

This release has 1 other change.

### Other changes

- Minor changes

## 3.31.0

This release has 1 other change.

### Other changes

- Validate nested subpath links

## 3.30.18

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.17

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.16

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.15

This release has 1 other change.

### Other changes

- More accurate file changes

## 3.30.14

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.13

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.12

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.11

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.10

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.9

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.8

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.7

This release has 1 other change.

### Other changes

- More abortSignal

## 3.30.6

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.5

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.4

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.3

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.2

This release has 1 other change.

### Other changes

- Update libs ([#137](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/issues/137))

## 3.30.1

This release has 1 other change.

### Other changes

- Minor changes

## 3.30.0

This release has 1 other change.

### Other changes

- Exclude paths from attachment collecting

## 3.29.3

This release has 1 other change.

### Other changes

- Minor changes

## 3.29.2

This release has 1 other change.

### Other changes

- Minor changes

## 3.29.1

This release has 1 other change.

### Other changes

- Minor changes

## 3.29.0

This release has 1 other change.

### Other changes

- Handle frontmatter links

## 3.28.1

This release has 1 other change.

### Other changes

- Minor changes

## 3.28.0

This release has 1 other change.

### Other changes

- Hide notice when non-verbose

## 3.27.0

This release has 1 other change.

### Other changes

- EmptyAttachmentFolderBehavior

## 3.26.3

This release has 1 other change.

### Other changes

- Minor changes

## 3.26.2

This release has 1 other change.

### Other changes

- Improve performance

## 3.26.1

This release has 1 other change.

### Other changes

- Minor changes

## 3.26.0

- Treat as attachment extensions setting
  - Inspired by: <https://github.com/RainCat1998/obsidian-custom-attachment-location/issues/147>

## 3.25.4

This release has 1 other change.

### Other changes

- Minor changes

## 3.25.3

This release has 1 other change.

### Other changes

- Minor changes

## 3.25.2

This release has 1 other change.

### Other changes

- Minor changes

## 3.25.1

This release has 1 other change.

### Other changes

- New template

## 3.25.0

This release has 1 other change.

### Other changes

- Show progress bar

## 3.24.16

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.15

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.14

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.13

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.12

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.11

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.10

This release has 1 other change.

### Other changes

- Update template

## 3.24.9

This release has 1 other change.

### Other changes

- Lint

## 3.24.8

This release has 1 other change.

### Other changes

- Format

## 3.24.7

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.6

This release has 1 other change.

### Other changes

- Refactor

## 3.24.5

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.4

This release has 3 other changes.

### Other changes

- Prevent unused alias
- Use copied file link first
- Fix infinite copies

## 3.24.3

This release has 1 other change.

### Other changes

- Replace console.log

## 3.24.2

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.1

This release has 1 other change.

### Other changes

- Minor changes

## 3.24.0

This release has 1 other change.

### Other changes

- Fix debug logging

## 3.23.0

This release has 1 other change.

### Other changes

- Show backup warnings

## 3.22.1

This release has 1 other change.

### Other changes

- Refactor

## 3.22.0

This release has 2 other changes.

### Other changes

- Add collect attachments in folder
- Exclude empty paths

## 3.21.18

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.17

This release has 1 other change.

### Other changes

- Add include/exclude paths

## 3.21.16

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.15

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.14

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.13

This release has 1 other change.

### Other changes

- Refactor to loop

## 3.21.12

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.11

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.10

This release has 1 other change.

### Other changes

- Avoid default exports

## 3.21.9

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.8

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.7

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.6

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.5

This release has 1 other change.

### Other changes

- Save only non-deferred views

## 3.21.4

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.3

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.2

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.1

This release has 1 other change.

### Other changes

- Minor changes

## 3.21.0

This release has 1 other change.

### Other changes

- Minor changes

## 3.20.1

This release has 1 other change.

### Other changes

- Refactor

## 3.20.0

This release has 7 other changes.

### Other changes

- Delete attachments after deleting note
- Fix attachment folder discovery
- Switch default value for `changeNoteBacklinksAlt`
- Fix race condition
- Pass shouldUpdateFilenameAliases
- Assign all registerRenameDeleteHandlers props
- Ensure RenameDeleteHandler is executed only once

## 3.19.0

This release has 2 other changes.

### Other changes

- Extract settings from originalLink
- Always preserve displayText

## 3.18.0

This release has 2 other changes.

### Other changes

- Don't remove folders with hidden files
- Pass shouldDeleteOrphanAttachments

## 3.17.0

This release has 1 other change.

### Other changes

- Remove to trash

## 3.16.0

This release has 1 other change.

### Other changes

- Preserve angle brackets and leading dot

## 3.15.0

This release has 3 other changes.

### Other changes

- Reuse RenameDeleteHandler
- Integrate with `Better Markdown Links`
- Handle same case scenarios

## 3.14.0

This release has 2 other changes.

### Other changes

- Don't change alias for markdown links
- Fix mobile build

## 3.13.3

This release has 2 other changes.

### Other changes

- Handle removed parent folder case
- Rename attachments before changing links

## 3.13.2

This release has 1 other change.

### Other changes

- Keep link/embed format

## 3.13.1

This release has 1 other change.

### Other changes

- Fix unnecessary creation of attachment folder

## 3.13.0

This release has 2 other changes.

### Other changes

- Check for race conditions
- Don't create fake files

## 3.12.0

This release has 1 other change.

### Other changes

- Add commands to convert only wiki embeds

## 3.11.0

This release has 4 other changes.

### Other changes

- Fix alias checks
- Resolve links better
- Generate links instead of constructing them manually
- Proper check overlapping change

## 3.10.0

This release has 1 other change.

### Other changes

- Stop long running operations on unload

## 3.9.0

This release has 1 other change.

### Other changes

- Fix root folder corner cases

## 3.8.0

This release has 2 other changes.

### Other changes

- Fix moving attachments
- Avoid unnecessary temp file/folder creations

## 3.7.0

This release has 2 other changes.

### Other changes

- Don't create file/folder  in getAttachmentFilePath
- When attachment folder is shared, move only uniquely used attachments

## 3.6.0

This release has 1 other change.

### Other changes

- Fix links in report file

## 3.5.1

This release has 1 other change.

### Other changes

- Fix more race conditions

## 3.5.0

This release has 2 other changes.

### Other changes

- Fix race conditions
- Update README about `Attachment Subfolder` setting

## 3.4.2

This release has 1 other change.

### Other changes

- Show warning on first load

## 3.4.1

This release has 1 other change.

### Other changes

- Don't show noop messages

## 3.4.0

This release has 1 other change.

### Other changes

- Add setting `Auto Collect Attachments`

## 3.3.2

This release has 1 other change.

### Other changes

- Proper check for identical attachments

## 3.3.1

This release has 1 other change.

### Other changes

- Create folder for report

## 3.3.0

This release has 1 other change.

### Other changes

- Don't delete empty folders if setting is not set

## 3.2.0

This release has 2 other changes.

### Other changes

- Add commands to run in current file
- Fix alias with leading dot

## 3.1.0

This release has 1 other change.

### Other changes

- Rewrite wiki -> markdown link converter

## 3.0.0

This release has 2 other changes.

### Other changes

- Fully rewrite rename logic
- Removed **"Subfolder name"** setting. See [README.md](./README.md) for the alternative.

## 2.1.0

This release has 1 other change.

### Other changes

- Check for missing file cache

## 2.0.0

This release has 3 other changes.

### Other changes

- Ensure notes are saved before collecting attachments
- Process notes in sorted order
- Simpler check for collectAttachmentsCurrentNote

## 1.3.0

This release has 2 other changes.

### Other changes

- Fix attachments for deleted notes
- Fix removal of embedded markdown files

## 1.2.0

This release has 1 other change.

### Other changes

- Handle deleted note cache properly

## 1.1.0

This release has 2 other changes.

### Other changes

- Fixed moving embedded `md` and `canvas` files
- Fixes metadata cache reliability

## 1.0.11

This release has 1 fix and 1 other change.

### Fixed

- wrong movement of transclusion markdown or canvas note as attachment by @jiyee in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/67>

### Other changes

- diff between collect attachments and mov ing files by @jiyee in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/71>

## 1.0.9

This release has 10 other changes.

### Other changes

- Update README.md by @kkYrusobad in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/35>
- Recognize path for invalid links as Obsidian does in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/40>
- Fix typo by @JadoJodo in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/42>
- Ability to use regex in ignoreFiles by @i-KishoreVarma in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/36>
- Increase line number in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/49>
- Remove part after # when resolve file in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/46>
- Check for renamed files before removing in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/60>
- Do accurate searches when validating vault consistency without hurting performance in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/51>
- Improve grammar and wording by @mairas in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/61>
- Get exact matching file before removal in <https://github.com/dy-sh/obsidian-consistent-attachments-and-links/pull/63>

## 1.0.8

This release has 5 other changes.

### Other changes

- Add pdf page check for non-embedded links
- Add support for pdf page sections
- Improve performance on big vaults
- Add command `Collect attachments in current note`
- Add support for ${filename} placeholder for attachments folder setting

## 1.0.7

This release has 1 other change.

### Other changes

- small fixes

## 1.0.6

This release has 4 other changes.

### Other changes

- links with sections (`#`) now supported
- `Check vault consistent` command generates report
- `ignore files and folders` setting
- many fixes

## 1.0.5

This release has 3 other changes.

### Other changes

- reorganize vault
- replace wikilinks
- reorganize links

## 1.0.4

This release has 2 other changes.

### Other changes

- reorganize links
- replace wilikinks

## 1.0.3

This release has 1 other change.

### Other changes

- collect files

## 1.0.2

This release has 2 other changes.

### Other changes

- don't try to move file twice
- show notices, read files not from cache

## 1.0.1

This release has 1 other change.

### Other changes

- Initial implementation
