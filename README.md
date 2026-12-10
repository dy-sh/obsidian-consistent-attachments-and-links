# Consistent Attachments and Links

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/mnaoumov) [![GitHub release](https://img.shields.io/github/v/release/dy-sh/obsidian-consistent-attachments-and-links)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27consistent-attachments-and-links%27%5D.downloads&label=Obsidian%20downloads)](https://community.obsidian.md/plugins/consistent-attachments-and-links) [![Minimum Obsidian version](https://img.shields.io/github/manifest-json/minAppVersion/dy-sh/obsidian-consistent-attachments-and-links?label=Obsidian)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/master/manifest.json) [![Coverage: 100%](https://img.shields.io/badge/coverage-100%25-brightgreen)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links)

> [!WARNING]
>
> **`Consistent Attachments and Links` is deprecated.** Install [`Vault Caretaker`](https://community.obsidian.md/plugins/vault-caretaker) instead: it checks every category of the consistency report as you edit, lists the problems in one view with quick fixes, and from its 2.1.0 offers to import this plugin's settings. Once it is enabled and your settings are imported, uninstall `Consistent Attachments and Links`. This plugin keeps working until then, and suggests the move on load and at the top of its settings tab. [Moving to Vault Caretaker](#moving-to-vault-caretaker) maps each command.

<!-- Separates the callouts; without it markdownlint reads them as one blockquote. -->

[Obsidian](https://obsidian.md/) resolves links with a clever search that only Obsidian has, so a vault can be perfectly navigable inside it and full of dead links the moment you open a note anywhere else — in another editor, published to `GitHub`, or exported as a folder.

This plugin makes that visible: it reports every link whose written path does not lead to its target, repairs a broken link's path when you pick the file it meant, and repairs names a platform you sync to would reject. It never rewrites a link into a style, moves an attachment or cleans up folders: where those matter, it reports and leaves the change to you.

> [!IMPORTANT]
>
> This plugin requires [Advanced Rename and Delete Handler](https://obsidian.md/plugins?id=advanced-rename-and-delete-handler), which handles renames and deletions for the whole vault since **4.0.0**. This plugin installs it in one click, which changes nothing on its own, and offers to hand your old settings across.

<!-- Separates the callouts; without it markdownlint reads them as one blockquote. -->

> [!WARNING]
>
> **Fix incompatible paths** renames files and folders across the whole vault, so it is crucial that you back up your vault before running it!

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/HEAD/images/screenshots/screenshot-desktop-1.png"><img src="images/screenshots/screenshot-desktop-1.png" alt="A name your other devices reject" width="600"></a>

<details>
<summary>More screenshots</summary>

<div>
<a href="https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/HEAD/images/screenshots/screenshot-desktop-2.png"><img src="images/screenshots/screenshot-desktop-2.png" alt="Repaired, with the original name kept" width="600"></a>
<a href="https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/HEAD/images/screenshots/screenshot-desktop-3.png"><img src="images/screenshots/screenshot-desktop-3.png" alt="What is broken or misplaced, changing nothing" width="600"></a>
<a href="https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/HEAD/images/screenshots/screenshot-mobile-1.png"><img src="images/screenshots/screenshot-mobile-1.png" alt="A name your other devices reject" width="270"></a>
<a href="https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/HEAD/images/screenshots/screenshot-mobile-2.png"><img src="images/screenshots/screenshot-mobile-2.png" alt="Repaired, with the original name kept" width="270"></a>
<a href="https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/HEAD/images/screenshots/screenshot-mobile-3.png"><img src="images/screenshots/screenshot-mobile-3.png" alt="What is broken or misplaced, changing nothing" width="270"></a>
</div>

</details>

<!-- markdownlint-enable MD033 -->

## Demo vault

**The documentation is a demo vault.** Every feature has a note that explains what it does and why you would want it, with example notes to run it against.

**[Start reading here](<./demo-vault/00 Start.md>)** — it is plain markdown, so it works on `GitHub` with nothing installed.

A copy of the vault ships with every release. You can access it via any of the following:

1. Running the `Consistent Attachments and Links: Open demo vault` command, on desktop. The command is not available on mobile, so use the next option there.
2. Downloading `consistent-attachments-and-links-demo-vault.zip` from the [Releases](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases). It unzips into a single `consistent-attachments-and-links-demo-vault-<version>` folder.
3. Browsing its source in [`demo-vault/`](./demo-vault/README.md) in this repository.

## What it does

- **Check vault consistency** reports, changing nothing, bad links, embeds and property links (links in the properties, the YAML frontmatter at the top of the note), HTML tags Obsidian does not know or sanitizes away (with [Advanced Metadata Cache](https://community.obsidian.md/plugins/advanced-metadata-cache)'s `HTML` module on), attachments outside their note's attachment folder, and names a platform you sync to would reject. Each section lists its first 1,000 entries and counts the rest, so the report stays small enough to open. [03 Check vault consistency](<./demo-vault/03 Check vault consistency.md>)
- **Fix broken links** offers, with its evidence, the file each broken link most likely meant, and repairs the link's path on your click. [09 Fix broken links](<./demo-vault/09 Fix broken links.md>)
- **Fix incompatible paths** repairs the names and paths that Windows, Android, Linux, macOS or iOS would reject, keeping the original name and every link. It shows every planned rename first: untick an item to skip it this time, or **Always keep** it to leave it out for good. Names in one folder that differ only in letter case are reported, never renamed, because which one to keep is your call. [08 Keep paths valid on every platform](<./demo-vault/08 Keep paths valid on every platform.md>)
- **Undo a bulk operation** reverts one run of either fix command, when the vault is in a `git` repository and **Commit bulk operations to `git`** is on: each run is committed on its own as `OP<n>`, so one `git revert` undoes it. [05 Settings](<./demo-vault/05 Settings.md>)
- **Every command**, and where the ones that left went. [07 Commands](<./demo-vault/07 Commands.md>)
- **Settings**, including which platforms the path repair enforces. [05 Settings](<./demo-vault/05 Settings.md>)
- **Obsidian's own settings matter too** — link format, attachment location — and the vault explains which ones to change and why. [06 Recommended Obsidian settings](<./demo-vault/06 Recommended Obsidian settings.md>)

## Moving to Vault Caretaker

[`Vault Caretaker`](https://community.obsidian.md/plugins/vault-caretaker) replaces this plugin. It checks every category of the consistency report as you edit, through the same shared code, and lists the problems in one view with quick fixes. With it enabled, **Check vault consistency** here still writes the report, opens it with a pointer to that view, and shows a notice whose **Open Problems** button opens it.

When it first starts, it offers to import this plugin's settings, with **Import** and **Dismiss**; its settings tab can offer it again. The import only reads this plugin's `data.json`, so import before you uninstall this plugin.

| `Consistent Attachments and Links` | `Vault Caretaker` |
| --- | --- |
| **Check vault consistency** | **Check entire vault**, then **Export problems to a note** for the report note. The `Problems` view stays current as you edit. |
| **Fix broken links** | **Quick fixes** on each broken link, with the same candidates and evidence, and **Fix all unambiguous** in the `Problems` view. There is no one view listing every broken link with all its candidates. |
| **Fix incompatible paths** | **Fix incompatible paths**, with the same review before anything is renamed. |
| **Undo a bulk operation...** | **Undo a bulk operation...**, under its **Commit bulk operations** setting. |

Two settings work differently:

1. **Include paths** has no counterpart: `Vault Caretaker` checks every path. The import names a non-empty value in its notice.
2. **Exclude paths** becomes **Ignore paths in Problems**, which hides those rows instead of skipping the check, so the editor still underlines their problems. It takes paths and the `*`, `**` and `?` globs only; the import names any other entry in its notice.

Two things stay here until you uninstall: the one-time offer of your old rename, delete and collect settings to `Advanced Rename and Delete Handler` and `Custom Attachment Location`, and the backup warning, whose job `Vault Caretaker`'s **Commit bulk operations** and **Undo** do instead. The full mapping, setting by setting, is in `Vault Caretaker`'s [parity table](https://github.com/mnaoumov/obsidian-vault-caretaker/blob/main/docs/consistent-attachments-and-links-parity.md).

## Where the old features went

<!-- The span keeps #attachment-subfolder-setting resolving: plugin versions before 3.0.0 link to it. -->
<!-- markdownlint-disable MD033 -->

<span id="attachment-subfolder-setting"></span>Link conversion, link-path rewriting, attachment collecting, rename and delete handling, `Delete empty folders`, `Reorganize vault` and the `Attachment Subfolder` setting moved to other plugins or were retired: [Where the old features went](<./docs/where-the-old-features-went.md>) maps each one to the plugin that owns it now.

<!-- markdownlint-enable MD033 -->

## See also

[My other Obsidian resources](https://mnaoumov.dev/obsidian/)

| Plugin | Features | How `Consistent Attachments and Links` differs |
| --- | --- | --- |
| [`Attachment Audit`](https://community.obsidian.md/plugins/attachment-audit) | Unused, duplicate, oversized, misnamed and misplaced attachment cleanup | Narrower attachment audit: reports placement against configured folders; also link/name checks |
| [`Broken Link Cleaner`](https://community.obsidian.md/plugins/broken-link-cleaner) | Wikilink-only scan; closest-name fix with a confidence threshold; removes broken links after review | Same goal, stricter evidence: no name-similarity guesses and never removes a link; also Markdown links, embeds, properties and file names |
| [`Broken Links`](https://community.obsidian.md/plugins/broken-links) | Broken target, heading and block browser; folder/file/link views | Broader checks: file names and path validity; link repair |
| [`File name length limit`](https://community.obsidian.md/plugins/file-name-length-limit) | Live naming warnings; no renaming | Broader audit and repair: renames invalid files; checks links; reports case collisions too |
| [`Filename Sanitizer`](https://community.obsidian.md/plugins/filename-sanitizer) | Automatic repair of new files after a quiet time; review list; rename log; name API for other plugins | Same goal for names, repaired on command: also per-platform lengths, reserved names and Unicode form; checks links |
| [`Find orphaned files and broken links`](https://community.obsidian.md/plugins/find-unlinked-files) | Reports orphaned/empty files, folders and uncreated notes; delete/archive | Complementary audit: validates written paths against their targets |
| [`Link Doctor`](https://community.obsidian.md/plugins/link-doctor) | Broken-link dashboard; Obsidian name matching; empty notes; no edits | Broader path checks: reports non-resolving written paths; repairs links |
| [`Safe Filename Linter`](https://community.obsidian.md/plugins/safe-filename-linter) | Invalid/troublesome filename character lint | Broader checks: per-platform name/path lengths and links |
| [`Sync-safe file names`](https://community.obsidian.md/plugins/sync-safe-file-names) | Automatic cross-device character replacement on create/rename | Broader repair: on command; lengths, reserved names, Unicode form; original names retained |
| [`Vault Link Check`](https://community.obsidian.md/plugins/vault-link-check) | Typo/alias suggestions; separates planned notes from broken links | Alternative repair evidence: `git` history, renamed folders and aliases; click to apply |
| [`Vault Inspector`](https://community.obsidian.md/plugins/vault-inspector) | Broken links, headings and blocks; orphan attachments; duplicates; empty notes; optional external URL checks; property types; large files | Narrower vault-health scope, stricter links: reports written paths Obsidian still resolves; adds path compatibility and misplaced attachments |
| [`Vault Caretaker`](https://community.obsidian.md/plugins/vault-caretaker) (my plugin) | Live analysis on every change; automatic repairs with Undo; Problems view and editor underlines with quick fixes; syntax checks | Same checks as a one-off report note: `Vault Caretaker` runs them live; adds the on-disk Unicode-form repair |

Last searched for similar plugins on 2026-11-25.

## Installation

The plugin is available in [the official Community Plugins repository](https://community.obsidian.md/plugins/consistent-attachments-and-links).

### Beta versions

To install the latest beta release of this plugin (regardless if it is available in [the official Community Plugins repository](https://community.obsidian.md) or not), follow these steps:

1. Ensure you have the [BRAT plugin](https://community.obsidian.md/plugins/obsidian42-brat) installed and enabled.
2. Click [Install via BRAT](https://intradeus.github.io/http-protocol-redirector?r=obsidian://brat?plugin=https://github.com/dy-sh/obsidian-consistent-attachments-and-links).
3. An Obsidian pop-up window should appear. In the window, click the `Add plugin` button once and wait a few seconds for the plugin to install.

## Debugging

By default, debug messages for this plugin (id: `consistent-attachments-and-links`) are hidden.

If you need to enable them, refer to the [documentation](https://mnaoumov.dev/obsidian-lib/guides/debugging/).

## Changelog

All notable changes to this project will be documented in the [CHANGELOG](./CHANGELOG.md).

## Contributing

Contributions are welcome — see [CONTRIBUTING](./CONTRIBUTING.md) to get set up.

## Support

<!-- markdownlint-disable MD033 -->

<a href="https://www.buymeacoffee.com/mnaoumov" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="60" width="217"></a>

<!-- markdownlint-enable MD033 -->

### Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/issues/new/choose), not as blank issues.

To report a bug from inside Obsidian, run the `Consistent Attachments and Links: Report a bug` command. It opens the bug form with the plugin version, the Obsidian version and your operating system already filled in.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## License

© [dy-sh](https://github.com/dy-sh/)

Maintainer: [Michael Naumov](https://github.com/mnaoumov/)
