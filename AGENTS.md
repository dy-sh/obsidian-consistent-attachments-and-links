# AGENTS.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/issues/new/choose), not as blank issues.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## Invariant: the plugin has one job, pointing to its successor

Since 6.0.0 `Consistent Attachments and Links` does nothing but point to `Vault Caretaker` (`vault-caretaker`, repo `mnaoumov/obsidian-vault-caretaker`), which checks every category of the old consistency report live and offers to import this plugin's settings. The owner deprecated this plugin in 5.6.0 and then ruled that a deprecated plugin keeps only its deprecation notice: "When we deprecate we should deprecate fully, leaving only a deprecation message." So, exactly like `Backlink Cache` 3.x and `Vault Problems` 2.x:

- While `Vault Caretaker` is not enabled, `PluginSuggestionComponent` from `@mnaoumov/obsidian-lib` suggests installing it, on load and in the settings tab.
- Once it is enabled, `SuccessorEnabledComponent` shows the notice `<code>Vault Caretaker</code> is enabled and replaces <code>Consistent Attachments and Links</code>, which no longer does anything. Uninstall it.`, with exactly one button: `Uninstall` (`app.plugins.uninstallPlugin`). There is no `Disable` and deliberately no decline, so the notice stays until the button is used: no timeout, no hiding on click and no close button (`shouldHideOnClick: false`, `shouldShowCloseButton: false`). The names go through `appendCodeBlock`, because a bare `<code>` inside a notice only changes the font. The button's spacing is in `src/styles/main.scss`.
- The only setting is `isVaultCaretakerSuggestionDeclined`, which the suggestion needs. The plugin registers no command, view, event or patch of its own, and has no dependency: the `Advanced Rename and Delete Handler` dependency and the two one-time settings handovers (to that plugin and to `Custom Attachment Location`) went with 6.0.0.

Do not bring any of the old report, repair or handover code back here: it belongs in `Vault Caretaker`. The history of what left and where it went is in `docs/where-the-old-features-went.md` and the changelog.

## Invariant: `data.json` keeps the settings of the earlier versions

`Vault Caretaker` (from its 2.1.0) offers to import `.obsidian/plugins/consistent-attachments-and-links/data.json` when it first starts. The settings component writes back only the keys it knows, so its first save would drop every setting of 5.x. `SettingsKeepingDataHandler` merges each save into the keys the file already held, so the old settings stay until the user moves over. Never save through a bare `PluginDataHandler`, and never tell users to delete `data.json`.

`successor-notice.desktop.integration.test.ts` pins both notices in a real Obsidian, using a stub successor written into the temporary vault. Obsidian counts a plugin as enabled only once it is in the saved `enabledPlugins` set, so the stub is enabled with `enablePluginAndSave`, not `enablePlugin`.

The README pictures are those two notices, rewritten by `npm run capture:screenshots`. Run it again, and upload the frames to the community listing, when either notice changes.

## Invariant: the GitHub repo is never archived

The plugin is retired in favour of `Vault Caretaker`, but the `GitHub` repo is NOT archived. Archiving makes the community directory archive the plugin, and its mirror bot then drops it from `obsidian-releases`' `community-plugins.json`. Obsidian checks for updates against that list only, so installed copies would stop receiving updates, this notice-only release included. `Backlink Cache` learned this on 2026-10-18.

## Pinned versions

An **exact** version (no `^`) is how a dependency is held back here, and it is also what makes it invisible to `update-npm-deps.ps1`: that script upgrades caret ranges and *silently* skips exact pins. Nothing will ever remind you a pin is stale, so every exact pin carries a release condition — the package, the reason and the command that tests the condition — in [`pinned-versions.json`](pinned-versions.json). **A pin added without an entry there cannot be retired by anyone but its author — do not add one.**

Today that is one pin: `overrides.typescript` = `6.0.3`, held below TypeScript 7 because `@typescript-eslint`'s parser crashes on the tsgo native API, so type-aware `ESLint` cannot run on 7.

## Security overrides (`katex`) and the historical `braces` advisory

Every override added to clear an advisory carries its reason and its release check in [`pinned-versions.json`](pinned-versions.json), so read them there rather than here: `katex` → `^0.19.0` (GHSA-238p-pmpm-9mq7, reached only through `markdownlint` → `micromark-extension-math`, which never loads KaTeX).

The `moment` override (GHSA-4p3w-j4w9-5jqw) is gone: it collapsed `eslint-plugin-obsidianmd`'s nested exact `obsidian` 1.12.3, which pinned `moment` 2.29.4, onto the direct `obsidian`'s `moment` 2.31.0. Since `@mnaoumov/obsidian-dev-toolkit` 15 brings `eslint-plugin-obsidianmd` 0.6.0, that nested copy no longer exists, and plain resolution gives one `moment` 2.31.0.

`braces` GHSA-vfj7-8cjw-p6xm was previously reported with no patched release available, so no override was added. On 2026-10-27, the installed tree still contains `braces@3.0.3`, but `npm ci` reports zero vulnerabilities. Keep the historical finding separate from the current audit result; re-check the advisory before adding an override.

The `brace-expansion` override block this section used to describe is gone: upstream backported the GHSA-mh99-v99m-4gvg fix to every legacy line, so plain resolution audits clean. The `eslint-plugin-import` → `npm:eslint-plugin-import-x` alias that came with it is gone too: it existed only because `eslint-plugin-import` needs `minimatch@^3`, and `minimatch@3` now resolves a patched `brace-expansion`. The real `eslint-plugin-import` installs without the alias.

## Security overrides (`extract-zip` GHSA-jmr9-qjv8-65gv)

`extract-zip` is vulnerable at **every** published version — the advisory range is `*` and `2.0.1` is the newest release — so there is nothing to override it *to*. It arrives here through

```text
@mnaoumov/obsidian-dev-toolkit → obsidian-integration-testing → webdriverio → @wdio/utils → @puppeteer/browsers@2.x → extract-zip
```

and no upgrade reaches it: even the newest `@wdio/utils` still declares `@puppeteer/browsers: ^2.2.0`. The fix therefore goes one level up — `overrides.@puppeteer/browsers` → `^3.2.0`, whose `3.x` line replaced `extract-zip` with `modern-tar`. That drops the vulnerable subtree entirely and **dedupes**: `puppeteer-core` already pulls `3.2.0` into this tree. The major bump is safe because `@wdio/utils` imports only `install`, `canDownload`, `resolveBuildId`, `detectBrowserPlatform`, `Browser`, `ChromeReleaseChannel` and `computeExecutablePath`, all still exported by `3.x`.

**Never take `npm audit fix --force` here** — its remedy downgrades `obsidian-integration-testing` from `10.x` to `1.1.2`. **Remove the override** when `@wdio/utils` moves to `@puppeteer/browsers@^3` itself; the `check` in [`pinned-versions.json`](pinned-versions.json) watches exactly that.
