import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import { type Colour, GRIPTERM, type Look, type Theme, lookOf, strong } from '@gripterm/core';
import type { ThemesLetter } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Sizes } from '../settings/sizes';
import { lettersWith } from './letters';

/** What is only to be seen, and not read, has to be so strong against what lies below (WCAG 2.2, 1.4.11). */
const SEEN = 3;

/** How the window looks. The program says it, and while the person makes a theme of their own it is that one. */
@Injectable()
export class Looks {
  /** Which themes there are, and which one the window has. Null until the program has said it. */
  public readonly themes = computed(() => this._themes());
  /** Every colour the window has now. */
  public readonly now = computed((): Look => { const tried = this._tried(); return tried === null ? this._themes()?.look ?? lookOf(GRIPTERM) : lookOf(tried); });
  /** In which font the terminals and the files are written. */
  public readonly letters = computed(() => lettersWith(this._sizes.now()?.font));

  private readonly _sizes = inject(Sizes);
  private readonly _themes = signal<ThemesLetter | null>(null);
  private readonly _tried = signal<Theme | null>(null);
  /** Made for dark paper or for light, as somebody else has chosen it, and as it is on ours. */
  private readonly _strong = computed(() => {
    const { base, side, field, pick, file } = this.now().window;
    const known = new Map<Colour, Colour>();
    return (colour: Colour): Colour => {
      const found = known.get(colour) ?? strong(colour, [base, side, field, pick], SEEN) ?? file;
      known.set(colour, found);
      return found;
    };
  });

  constructor() {
    const { documentElement: { style } } = inject(DOCUMENT);
    inject(CONNECTION).onLetter((letter) => { if (letter.kind === 'themes') this._themes.set(letter); });
    effect(() => {
      // Until then the page has the colours it has come with, and those are right.
      if (this._themes() === null) return;
      const { isLight, window } = this.now();
      for (const [name, colour] of Object.entries(window)) style.setProperty(`--${name}`, colour);
      style.setProperty('color-scheme', isLight ? 'light' : 'dark');
    });
    effect(() => { style.setProperty('--mono', this.letters()); });
  }

  /** The window looks so for now, and nobody else hears of it. Null when the person is done. */
  public try(theme: Theme | null): void {
    this._tried.set(theme);
  }

  /** A colour somebody else has chosen, so that it can be seen on the paper of this window. Null for what has no colour of its own. */
  public onPaper(colour: Colour | null): Colour {
    return colour === null ? this.now().window.file : this._strong()(colour);
  }
}
