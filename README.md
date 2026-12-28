# Consistent Attachments and Links

[![GitHub release](https://img.shields.io/github/v/release/dy-sh/obsidian-consistent-attachments-and-links)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27consistent-attachments-and-links%27%5D.downloads&label=Obsidian%20downloads)](https://community.obsidian.md/plugins/consistent-attachments-and-links) [![Minimum Obsidian version](https://img.shields.io/github/manifest-json/minAppVersion/dy-sh/obsidian-consistent-attachments-and-links?label=Obsidian)](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/master/manifest.json)

An [Obsidian](https://obsidian.md/) plugin that reports links whose written path does not lead to their target and misplaced attachments, and repairs broken links and incompatible file names.

> [!WARNING]
>
> **Version 6.0.0 contains none of these features.** They were removed in that release, which only shows a notice suggesting a different plugin. To keep using the features, install version [5.5.0](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases/tag/5.5.0), the last release before the plugin was marked as deprecated.

## Installing version 5.5.0

1. Download `main.js`, `manifest.json` and `styles.css` from the [5.5.0 release](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases/tag/5.5.0).
2. Put them in `<your vault>/.obsidian/plugins/consistent-attachments-and-links/`, replacing the files that are there. Leave `data.json` in place: it holds your settings.
3. Restart Obsidian, and do not update this plugin to 6.0.0.

Version 5.5.0 requires the [Advanced Rename and Delete Handler](https://community.obsidian.md/plugins/advanced-rename-and-delete-handler) plugin.

What version 5.5.0 does is described in [its README](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/blob/5.5.0/README.md).

## Where the old features went

<!-- The span keeps #attachment-subfolder-setting resolving: plugin versions before 3.0.0 link to it. -->
<!-- markdownlint-disable MD033 -->

<span id="attachment-subfolder-setting"></span>Some features left the plugin in earlier versions: [Where the old features went](<./docs/where-the-old-features-went.md>) lists them.

<!-- markdownlint-enable MD033 -->

## Changelog

All notable changes to this project will be documented in the [CHANGELOG](./CHANGELOG.md).

## Contributing

Contributions are welcome — see [CONTRIBUTING](./CONTRIBUTING.md) to get set up.

### Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/issues/new/choose), not as blank issues.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## License

© [dy-sh](https://github.com/dy-sh/)
