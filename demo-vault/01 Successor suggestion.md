# Successor suggestion

`Consistent Attachments and Links` shows one of two notices when it loads, depending on [Vault Caretaker](https://community.obsidian.md/plugins/vault-caretaker), the plugin that replaced it.

**While `Vault Caretaker` is not enabled**, the notice says that `Consistent Attachments and Links` no longer does anything and offers to install it. Its button reads **Install and enable**, or **Enable** when `Vault Caretaker` is installed but switched off. **Not now** silences the notice until you clear that answer.

**Once `Vault Caretaker` is enabled**, `Consistent Attachments and Links` has nothing left to offer, so the notice asks you to remove it:

> `Vault Caretaker` is enabled and replaces `Consistent Attachments and Links`, which no longer does anything. Uninstall it.
>
> **Uninstall**

There is no "not now" on that one: staying installed beside its successor does nothing for you.

The same banner is the only content of **Settings -> Community plugins -> `Consistent Attachments and Links`**. The settings tab ignores a "not now", because opening it is a fresher signal than an answer you gave earlier.

## The one stored key

The plugin keeps one key of its own in its `data.json`, and it is bookkeeping rather than a toggle you set. It leaves the settings of its earlier versions in that file, because `Vault Caretaker` offers to import them when it first starts:

- `isVaultCaretakerSuggestionDeclined`
  - whether you have answered **Not now** to the suggestion. It silences the notice, not the settings-tab banner.

## See it again

If you have already answered **Not now**, clear that answer and reload the plugin to get the notice back:

```code-button
---
caption: Show the successor suggestion again
---
await require('/demoSetup.ts').showSuggestionAgain(app);
```

Manual equivalent: set `isVaultCaretakerSuggestionDeclined` to `false` in the plugin's `data.json`, then disable and enable **`Consistent Attachments and Links`** in **Settings -> Community plugins**.
