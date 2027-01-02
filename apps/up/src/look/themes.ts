import { type LaunchPlan, type NotNow, type OwnTheme, READY, type Theme, type ThemeChoice, USUAL_THEME, isReady, isSameName, textOfTheme, themeIn, withOther, withTheme } from '@gripterm/core';
import { type ThemesLetter, themesLetter } from '@gripterm/protocol';
import type { Knows } from '../files/knows';
import { LooksAfter } from '../storage/looks-after';
import type { Colours } from '../terminals/screen';
import { ThemeFiles } from './theme-files';

interface Around {
  /** The data folder. */
  readonly data: string;
  /** What the person has chosen for this window, and how they choose something else. */
  readonly chosen: () => ThemeChoice;
  readonly choose: (theme: ThemeChoice) => void;
  /** The window looks otherwise now, or there are other themes to choose from. */
  readonly changed: (now: ThemesLetter) => void;
  readonly toTheBin: (file: string) => Promise<NotNow | null>;
}

const NOT_HERE: NotNow = { refused: 'This theme is not here any more.' };
/** Where the page begins. */
const BEGINS = /<html\b/iu;

/** The themes of the person beside those that are there from the beginning, and the one this window has. */
export class Themes {
  private readonly _around: Around;
  private readonly _files: ThemeFiles;
  private readonly _watch: LooksAfter<OwnTheme>;
  private _own: readonly OwnTheme[] = [];

  private constructor(around: Around) {
    this._around = around;
    this._files = new ThemeFiles(around.data);
    this._watch = new LooksAfter<OwnTheme>(this._files, (own) => { this._become(own); });
  }

  public get letter(): ThemesLetter {
    return themesLetter(this._around.chosen(), this._own);
  }

  /** What the agents draw on. */
  public get paper(): LaunchPlan['paper'] {
    return this.letter.look.isLight ? 'light' : 'dark';
  }

  /** What an agent hears that asks for the colours of its terminal. All of them begin with dark paper, so on that nobody says anything. */
  public get colours(): Colours | null {
    const { isLight, terminal: { foreground, background } } = this.letter.look;
    return isLight ? { ink: foreground, paper: background } : null;
  }

  /** What a page asks about them. */
  public get knows(): Knows<'add-theme' | 'change-theme' | 'drop-theme' | 'theme'> {
    return {
      theme: async ({ theme }) => await this.textOf(theme),
      'add-theme': async ({ text, called, when = null }) => await Promise.resolve(this._read(text, called, (theme) => {
        const found = withTheme(this._own, theme, when);
        // Whoever brings one wants to see it.
        return 'taken' in found ? { id: null, taken: found.taken } : this._keep(found.after, { kind: 'own', id: found.id }) ?? { id: found.id, taken: null };
      })),
      'change-theme': async ({ id, text }) => await Promise.resolve(this._read(text, id, (theme) => {
        const next = withOther(this._own, id, theme);
        return 'refused' in next ? next : this._keep(next.after) ?? {};
      })),
      'drop-theme': async ({ id }) => await this._drop(id),
    };
  }

  /** With what lies there, before anybody sees the window. */
  public static async open(around: Around): Promise<Themes> {
    const themes = new Themes(around);
    themes._own = await themes._files.look();
    return themes;
  }

  /** The person wants the window to look so from now on. */
  public choose(theme: ThemeChoice): void {
    this._around.choose(theme);
    this._around.changed(this.letter);
  }

  public begin(): void {
    this._watch.begin();
  }

  public end(): void {
    this._watch.end();
  }

  /** The page has its colours from the first moment: light paper would be dark for a blink otherwise. */
  public dressed(html: string): string {
    const { look: { isLight, window } } = this.letter;
    const style = [...Object.entries(window).map(([name, colour]) => `--${name}:${colour}`), `color-scheme:${isLight ? 'light' : 'dark'}`].join(';');
    return html.replace(BEGINS, `<html style="${style}"`);
  }

  /** The file of one of them. Of those that are there from the beginning there is none on the disk. */
  public async textOf({ kind, id }: ThemeChoice): Promise<NotNow | { readonly path: string | null; readonly text: string }> {
    if (kind === 'own') return await this._files.textOf(id);
    return isReady(id) ? { path: null, text: textOfTheme(READY[id]) } : NOT_HERE;
  }

  private _read<Answer extends object>(text: string, called: string, then: (theme: Theme) => Answer | NotNow): Answer | NotNow {
    const read = themeIn(text, called);
    if ('theme' in read) return then(read.theme);
    const { why, line } = read.wrong;
    return { refused: line === null ? why : `Line ${line}: ${why}` };
  }

  /** Writes it down, and the window has that one from now on when it is said. */
  private _keep(after: readonly OwnTheme[], chosen?: ThemeChoice): NotNow | null {
    const why = this._files.keep(this._own, after);
    if (why !== null) {
      this._watch.lookNow();
      return { refused: why };
    }
    if (chosen !== undefined) this._around.choose(chosen);
    this._become(after);
    return null;
  }

  private async _drop(id: string): Promise<NotNow | object> {
    const before = this._own;
    const after = before.filter((one) => one.id !== id);
    if (after.length === before.length) return NOT_HERE;
    const why = await this._files.takeAway(before, after, this._around.toTheBin) ?? this._files.keep(before, after);
    if (why !== null) return { refused: why };
    // Nobody has to hear that the theme is gone which they have taken away themselves.
    const { kind, id: chosen } = this._around.chosen();
    if (kind === 'own' && isSameName(chosen, id)) this._around.choose(USUAL_THEME);
    this._become(after);
    return {};
  }

  private _become(own: readonly OwnTheme[]): void {
    if (own === this._own) return;
    this._own = own;
    this._around.changed(this.letter);
  }
}
