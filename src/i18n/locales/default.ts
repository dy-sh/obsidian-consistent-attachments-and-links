import type { DefaultTranslationsBase } from '@mnaoumov/obsidian-lib/i18n/default-translations';

import { en as obsidianLibEn } from '@mnaoumov/obsidian-lib/i18n/locales/en';

export const defaultTranslations = {
  ...obsidianLibEn,
  htmlProblems: {
    report: {
      missing: '(line {{line}}): `{{html}}` points at a missing file: `{{linkpath}}`',
      noProblems: 'No problems found',
      notChecked: '> [!NOTE]\n> Not checked: {{noteCount}} note(s). `Advanced Metadata Cache` answered nothing for them: its `HTML` module is off, or it is still indexing them. Turn the module on, or check again later.',
      sanitized: '(line {{line}}): `{{html}}` is changed or removed when Obsidian renders it',
      title: 'HTML problems',
      unavailable: 'Not checked: needs the `Advanced Metadata Cache` plugin, version 2.5.0 or later, with its `HTML` module turned on.',
      unknown: '(line {{line}}): `{{html}}` is not a known HTML element'
    }
  },
  misplacedAttachment: {
    report: {
      alsoUsedBy: ' (also used by {{notes}})',
      linksToExternal: '{{noteLink}} links to external {{attachmentLink}}',
      noProblems: 'No problems found',
      noteAttachmentFolder: 'This note\'s attachment folder is `{{properAttachmentFolderPath}}`',
      properNote: '{{noteLink}} (its proper note)',
      skipped: 'Not checked: \'Links to attachments outside the note\'s folder\' is set to \'Ignore\'.',
      title: 'Misplaced attachments'
    }
  },
  pathCompatibility: {
    notice: {
      nameCollisionsLeft: 'Left {{count}} item(s) whose names collide as they are: {{paths}}. Which of the names to keep is your call: rename or merge one of each group, then check again.',
      noPlatformsEnabled: 'No platforms are selected and \'Normalize Unicode names to NFC\' is off, so there is nothing to check. Enable at least one under \'Ensure path compatibility on\', or turn that setting on.',
      nothingToRepair: 'No paths found that need to be repaired',
      repaired: 'Repaired {{count}} path(s)',
      unicodeCollision: 'Did not normalize {{count}} name(s) to NFC: {{paths}}. The same folder on disk already holds a separate item with the NFC spelling of that name, so renaming would overwrite it. Rename or merge one of the two outside Obsidian.',
      unrepairable: 'Could not repair {{count}} path(s): {{paths}}. Every character of the name would have to be removed.'
    },
    progressBar: {
      message: 'Checking path compatibility {{iterationString}} - \'{{path}}\'.',
      title: 'Repairing incompatible paths...'
    },
    report: {
      cannotRepair: 'Cannot be repaired automatically: every character of the name would have to be removed.',
      leftToUser: 'Not repaired automatically: which of the colliding names to keep is your call. Rename or merge one of them.',
      noProblems: 'No problems found',
      title: 'Path compatibility',
      vaultRootWarning: 'The vault root path is {{realLength}} characters long, which is more than the configured maximum of {{maxLength}}. Every path check below is therefore stricter than this machine actually requires. Raise \'Maximum vault root path length\' to match.',
      wouldBecome: 'Would become: `{{newPath}}`'
    },
    review: {
      alwaysKeep: 'Always keep',
      alwaysKeepTooltip: 'Never report or repair this item again. Adds it to \'Keep names unchanged in these paths\'.',
      cannotRepair: 'Cannot be repaired automatically: every character of the name would have to be removed.',
      kept: 'Kept as it is. It will not be reported or repaired again.',
      rename: 'Rename {{count}} ticked',
      selectAll: 'Select all',
      selectNone: 'Select none',
      summary: '{{count}} item(s) would be renamed. Untick an item to leave it as it is this time, or choose \'Always keep\' to leave it out for good. Nothing is renamed until you confirm.',
      title: 'Review incompatible paths'
    },
    violation: {
      bytes: 'bytes',
      characters: 'characters',
      forbiddenCharacter: 'Contains {{characters}}, which {{platform}} does not allow in a name.',
      nameCollisionCase: 'Names {{names}} in one folder differ only in letter case, which {{platform}} treats as one name, so a sync there keeps only one of them.',
      nameCollisionUnicodeForm: 'Names {{names}} in one folder are the same name once both are in composed Unicode form (NFC), so Obsidian and most tools see only one of them.',
      nameTooLong: 'Name is {{length}} {{unit}} long, over the {{limit}} {{platform}} allows.',
      obsidianForbiddenCharacter: 'Contains {{characters}}, which Obsidian links do not work with. The file system stores the name fine.',
      pathTooLong: 'Path is {{length}} {{unit}} long, over the {{limit}} {{platform}} allows. That counts {{vaultRootLength}} for the vault root and 1 for the separator after it.',
      reservedName: 'Name is reserved on {{platform}}.',
      trailingCharacter: 'Name ends with a dot or a space, which {{platform}} does not allow.',
      unicodeNotNormalized: 'Name is stored on disk in decomposed Unicode form (NFD), not the composed form (NFC) Obsidian uses. Sync, git and backup tools see the two as different names. The repair keeps the name and stores it in NFC.'
    }
  },
  report: {
    truncated: '> [!NOTE]\n> Not listed: {{omittedCount}} more. Each section lists its first {{limit}}, so the report stays small enough to open. A list this long usually has one cause, such as an attachment folder setting that no existing attachment matches. Fix it and check again, or leave paths out with \'Exclude paths\'.'
  },
  vaultProblems: {
    notice: {
      message: ' shows these problems live, as you edit, with quick fixes.',
      openProblems: 'Open Problems'
    },
    report: {
      pointer: '> [!TIP]\n> `Vault Caretaker` shows these problems live, as you edit, with quick fixes. Run its `Open Problems` command to see them.\n\n'
    }
  }
} as const satisfies DefaultTranslationsBase;
