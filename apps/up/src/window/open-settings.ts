import { type Address, type Arrangement, type Begun, type BoardArrangement, type DIALS, type ListArrangement, type Settings, type ThemeChoice, USUAL_SETTINGS, USUAL_THEME, type Way, sameAddress, turned, withBegun } from '@gripterm/core';
import type { ProgramLetter } from '@gripterm/protocol';
import { Memo } from '../storage/memo';
import { SettingsFile } from '../storage/settings-file';
import type { Told } from '../told';

/** What was chosen the last time; null when somebody else holds the file. That costs the sizes, and nobody has to go without the agents for it. */
function chosenBefore(file: SettingsFile, complain: (words: string) => void): Settings | null {
  const usual = 'The settings could not be read, so everything has its usual size.';
  try {
    const { settings, putAside } = file.read(Date.now());
    if (putAside !== null) complain(`${usual} They were put aside: ${putAside}`);
    return settings;
  } catch (error) {
    complain(`${usual} What is changed now holds until the window is closed. ${String(error)}`);
    return null;
  }
}

export interface OpenSettings {
  readonly letter: () => ProgramLetter;
  readonly inFront: () => Address | undefined;
  readonly bringToFront: (terminal: Address) => void;
  /** Nothing is written down any more. */
  readonly end: () => void;
  readonly turn: (setting: keyof typeof DIALS, way: Way) => void;
  readonly arrange: (files: Arrangement) => void;
  readonly arrangeList: (list: ListArrangement) => void;
  readonly arrangeBoard: (board: BoardArrangement) => void;
  readonly openMarkdown: (how: Settings['markdown']) => void;
  readonly theme: () => ThemeChoice;
  readonly chooseTheme: (theme: ThemeChoice) => void;
  /** Null for the usual one. */
  readonly chooseFont: (font: string | null) => void;
  /** The person has begun something new at a stage. */
  readonly begin: (begun: Begun) => void;
}

/** How big things are in the window, where they are and how they open. It holds for every page, and it is there the next time. */
export function openSettings(data: string, { complain, tell }: Pick<Told, 'complain' | 'tell'>): OpenSettings {
  const file = new SettingsFile(data);
  const before = chosenBefore(file, complain);
  // What could not be read is still there, and nobody writes over it.
  const memo = new Memo('The settings', before === null ? { write: (): void => undefined } : file, complain);
  let settings = before ?? USUAL_SETTINGS;
  const letter = (): ProgramLetter => ({ kind: 'settings', settings });
  const become = (next: Settings): void => {
    settings = next;
    memo.write(settings);
    tell(letter());
  };
  // The page knows where it is, so nobody is told.
  const bringToFront = (inFront: Address): void => {
    if (settings.inFront !== undefined && sameAddress(settings.inFront, inFront)) return;
    settings = { ...settings, inFront };
    memo.write(settings);
  };
  return {
    letter, bringToFront,
    inFront: () => settings.inFront,
    end: () => { memo.end(); },
    turn: (setting, way) => { become(turned(settings, setting, way)); },
    arrange: (files) => { become({ ...settings, files }); },
    arrangeList: (list) => { become({ ...settings, list }); },
    arrangeBoard: (board) => { become({ ...settings, board }); },
    openMarkdown: (markdown) => { become({ ...settings, markdown }); },
    theme: () => settings.theme ?? USUAL_THEME,
    chooseTheme: (theme) => { become({ ...settings, theme }); },
    chooseFont: (font) => { become({ ...settings, font: font ?? undefined }); },
    begin: (begun) => { become(withBegun(settings, begun)); },
  };
}
