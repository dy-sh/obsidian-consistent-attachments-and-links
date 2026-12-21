# Consistent Attachments and Links

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/mnaoumov) [![GitHub release](https://img.shields.io/github/v/release/dy-sh/obsidian-consistent-attachments-and-links)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27consistent-attachments-and-links%27%5D.downloads&label=Obsidian%20downloads)](https://community.obsidian.md/plugins/consistent-attachments-and-links) [![Minimum Obsidian version](https://img.shields.io/github/manifest-json/minAppVersion/dy-sh/obsidian-consistent-attachments-and-links?label=Obsidian)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/master/manifest.json) [![Coverage: 100%](https://img.shields.io/badge/coverage-100%25-brightgreen)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links)

Deprecated: install [`Vault Caretaker`](https://community.obsidian.md/plugins/vault-caretaker) instead. Points to it and does nothing else.

> [!WARNING]
>
> **`Consistent Attachments and Links` no longer does anything but point to its successor.** Install [`Vault Caretaker`](https://community.obsidian.md/plugins/vault-caretaker) instead: it checks every category of the old consistency report as you edit, lists the problems in one view with quick fixes, and offers to import this plugin's settings when it first starts. Once it is enabled and your settings are imported, uninstall `Consistent Attachments and Links`.

This plugin used to report every link in an [Obsidian](https://obsidian.md/) vault whose written path does not lead to its target, repair a broken link's path, and repair names a platform you sync to would reject. All of that lives in [`Vault Caretaker`](https://community.obsidian.md/plugins/vault-caretaker) now, and since version 6.0.0 every part of it is gone from here.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/HEAD/images/screenshots/screenshot-desktop-1.png"><img src="images/screenshots/screenshot-desktop-1.png" alt="Points you to its successor" width="600"></a>

<details>
<summary>More screenshots</summary>

<a href="https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/HEAD/images/screenshots/screenshot-desktop-2.png"><img src="images/screenshots/screenshot-desktop-2.png" alt="Once the successor is enabled, asks to be removed" width="600"></a>

</details>

<!-- markdownlint-enable MD033 -->

## Demo vault

**The documentation is an interactive demo vault.** Its one feature note explains both notices and lets you bring the suggestion back.

**[Start reading here](<./demo-vault/00 Start.md>)** — it is plain markdown, so it works on `GitHub` with nothing installed.

A copy of the vault ships with every release. You can access it via any of the following:

1. Downloading `consistent-attachments-and-links-demo-vault.zip` from the [Releases](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases). It unzips into a single `consistent-attachments-and-links-demo-vault-<version>` folder.
2. Browsing its source in [`demo-vault/`](./demo-vault/README.md) in this repository.

## What it does

- **It suggests installing `Vault Caretaker`** while that plugin is not enabled, with a notice on load and a banner in its settings. [01 Successor suggestion](<./demo-vault/01 Successor suggestion.md>)
- **It asks to be removed** once `Vault Caretaker` is enabled, with one button: uninstall `Consistent Attachments and Links`. [01 Successor suggestion](<./demo-vault/01 Successor suggestion.md>)

Nothing else. It no longer checks the vault, writes a report, repairs links or names, or registers any command. It leaves the settings of its earlier versions in its `data.json`, so that `Vault Caretaker` can import them.

## Moving to Vault Caretaker

When [`Vault Caretaker`](https://community.obsidian.md/plugins/vault-caretaker) first starts, it offers to import this plugin's settings, with **Import** and **Dismiss**; its settings tab can offer it again. The import only reads this plugin's `data.json`, so import before you uninstall this plugin.

| What `Consistent Attachments and Links` had | `Vault Caretaker` |
| --- | --- |
| **Check vault consistency** | **Check entire vault**, then **Export problems to a note** for the report note. The `Problems` view stays current as you edit. |
| **Fix broken links** | **Quick fixes** on each broken link, with the same candidates and evidence, and **Fix all unambiguous** in the `Problems` view. There is no one view listing every broken link with all its candidates. |
| **Fix incompatible paths** | **Fix incompatible paths**, with the same review before anything is renamed. |
| **Undo a bulk operation...** | **Undo a bulk operation...**, under its **Commit bulk operations** setting. |

Two settings work differently:

1. **Include paths** has no counterpart: `Vault Caretaker` checks every path. The import names a non-empty value in its notice.
2. **Exclude paths** becomes **Ignore paths in Problems**, which hides those rows instead of skipping the check, so the editor still underlines their problems. It takes paths and the `*`, `**` and `?` globs only; the import names any other entry in its notice.

The full mapping, setting by setting, is in `Vault Caretaker`'s [parity table](https://github.com/mnaoumov/obsidian-vault-caretaker/blob/main/docs/consistent-attachments-and-links-parity.md).

## Where the old features went

<!-- The span keeps #attachment-subfolder-setting resolving: plugin versions before 3.0.0 link to it. -->
<!-- markdownlint-disable MD033 -->

<span id="attachment-subfolder-setting"></span>Link conversion, link-path rewriting, attachment collecting, rename and delete handling, `Delete empty folders`, `Reorganize vault` and the `Attachment Subfolder` setting left this plugin before it was retired: [Where the old features went](<./docs/where-the-old-features-went.md>) maps each one to the plugin that owns it now.

<!-- markdownlint-enable MD033 -->

## See also

[My other Obsidian resources](https://mnaoumov.dev/obsidian/)

| Plugin | Features | How `Consistent Attachments and Links` differs |
| --- | --- | --- |
| [`Vault Caretaker`](https://community.obsidian.md/plugins/vault-caretaker) (my plugin) | Live analysis on every change; automatic repairs with Undo; Problems view and editor underlines with quick fixes; the old consistency report's checks | Its predecessor; this one only suggests installing it and removing itself |

Last searched for similar plugins on 2026-12-09.

## Installation

Do not install this plugin: install [Vault Caretaker](https://community.obsidian.md/plugins/vault-caretaker) from the official Community Plugins repository instead.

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

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## License

© [dy-sh](https://github.com/dy-sh/)

Maintainer: [Michael Naumov](https://github.com/mnaoumov/)
