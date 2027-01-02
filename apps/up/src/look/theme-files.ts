import path from 'node:path';
import { type OwnTheme, isSameName, ownThemeOf, textOfTheme } from '@gripterm/core';
import { OwnFiles } from '../storage/own-files';

/** The themes of the person, each in a file of its own. */
export class ThemeFiles extends OwnFiles<OwnTheme> {
  constructor(data: string) {
    super({
      folder: path.join(data, 'themes'), order: (one, other) => one.id.localeCompare(other.id, 'en'), isSameName,
      read: (id, text, before) => ownThemeOf(id, text, before),
      unread: (id, why, before) => ({ id, theme: before?.theme ?? null, wrong: { why, line: null } }),
      textOf: ({ theme }) => (theme === null ? null : textOfTheme(theme)),
      says: {
        isAnother: 'This file was changed meanwhile. The window shows it now: do it once more.', isTaken: 'There is a file with this name already. It is shown now: do it once more.',
        isGone: 'This theme is not here any more.', isTooLarge: 'This file is too large for a theme.',
      },
    });
  }
}
