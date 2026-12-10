# Where the old features went

> [!WARNING]
>
> **`Consistent Attachments and Links` itself is retired.** Since 6.0.0 it only points to [`Vault Caretaker`](https://community.obsidian.md/plugins/vault-caretaker), which took over the report, broken-link and path repair and offers to import its settings. The last row below says how.

`Consistent Attachments and Links` was cut down over time to reporting and path repair, and then retired. Each feature it used to have now has a single owner, so two plugins no longer carry copies of the same feature. The [changelog](../CHANGELOG.md) says which release moved each one.

| What you used | Where it lives now | What to do |
| --- | --- | --- |
| Rewriting links and moving attachments on rename, move and delete (until 4.0.0) | [Advanced Rename and Delete Handler](https://obsidian.md/plugins?id=advanced-rename-and-delete-handler) | Install it and turn on its rename and delete handling. |
| `Delete empty folders`, automatic and manual | [Advanced Rename and Delete Handler](https://obsidian.md/plugins?id=advanced-rename-and-delete-handler) | The automatic half is its **Empty folder behavior** setting. The manual command kept its name and id there, so an existing hotkey keeps working. |
| The four `Replace all wiki…` commands | [Advanced Link Format](https://community.obsidian.md/plugins/better-markdown-links) (formerly `Better Markdown Links`) | It converts one file, one folder or the whole vault, and can convert as you type. Neither this plugin nor `Vault Caretaker` treats a wikilink as a defect. |
| The four `Convert all … paths to relative` commands | [Advanced Link Format](https://community.obsidian.md/plugins/better-markdown-links) | It owns link paths as well as link style. `Vault Caretaker` lists a path that does not resolve. |
| **Collect attachments**, **Move attachment to proper folder** and collecting as you edit (until 5.0.0) | [Custom Attachment Location](https://community.obsidian.md/plugins/obsidian-custom-attachment-location) | Install it and set its attachment folder. `Vault Caretaker` reports a misplaced attachment. |
| `Reorganize vault` | Retired | Every step but the last moved to the plugins above, so run `Vault Caretaker`'s **Fix incompatible paths** — it does exactly what `Reorganize vault` still did. |
| The `Attachment Subfolder` setting (until [3.0.0](https://github.com/dy-sh/obsidian-consistent-attachments-and-links/releases/tag/3.0.0)) | [Custom Attachment Location](https://community.obsidian.md/plugins/obsidian-custom-attachment-location) | It chooses the folder each new attachment goes into, per note or per anything a pattern can express. Without it, Obsidian's built-in [`Default location for new attachments`](https://help.obsidian.md/Editing+and+formatting/Attachments#Change+default+attachment+location) decides. |
| Everything left: **Check vault consistency**, **Fix broken links**, **Fix incompatible paths**, **Undo a bulk operation...** and their settings (deprecated in 5.6.0, removed in 6.0.0) | [Vault Caretaker](https://community.obsidian.md/plugins/vault-caretaker) | Install it and accept its offer to import this plugin's settings, then uninstall this plugin. Its `Problems` view checks the same categories as you edit. **Include paths** has no counterpart, and **Exclude paths** hides rows rather than skipping the check. [Moving to Vault Caretaker](../README.md#moving-to-vault-caretaker) maps each command. |
