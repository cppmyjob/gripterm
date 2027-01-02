import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, linkedSignal, output, signal } from '@angular/core';
import { type Colour, TERMINAL_NAMES, type TerminalName, type Theme, isSameName, lookOf, movedIn, textOfTheme, themeName } from '@gripterm/core';
import { Questions } from '../connection/questions';
import { FocusFirst } from '../look/focus-first';
import { Looks } from '../look/looks';
import { isFirst } from '../terminals/presses';
import type { Making } from './themes';

type Few = ReturnType<typeof movedIn>[number];
interface Row {
  readonly name: Few;
  readonly words: string;
  readonly more?: string;
}
/** Everything else follows from these. */
const FEW: readonly Row[] = [
  { name: 'background', words: 'Paper' }, { name: 'foreground', words: 'Letters' }, { name: 'bar', words: 'Bar and buttons' }, { name: 'calls', words: 'Waits for you', more: 'the one warm colour' }, { name: 'work', words: 'At work' },
];
/** "brightRed" as somebody says it. */
const inWords = (name: TerminalName): string => name.replace(/^./u, (first) => first.toUpperCase()).replace(/[A-Z]/gu, (letter, at: number) => (at === 0 ? letter : ` ${letter.toLowerCase()}`));
const LIST = new Intl.ListFormat('en');
/** As long as a colour of the picker: six digits, or three. */
const SOLID = /^#(?:[0-9a-f]{3}){1,2}$/iu;

/** The few colours from which a theme is made. The window has it while the person chooses, and what they have chosen is written down at once: there is nothing to lose here and nothing to save. */
@Component({
  selector: 'g-make-theme',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <button type="button" class="quiet back" (click)="isFirst($event) && done.emit()">‹ All themes</button>
    <input #name class="name" autocomplete="off" aria-label="Name of the theme" [gFocusFirst]="making().id === null" [value]="theme().name" (input)="call(name.value)" (change)="keep()" (keydown.enter)="done.emit()">
    <p>@if (making().from; as from) { It began as a copy of “{{ from }}”. }The whole window changes while you choose.</p>
    @for (row of few; track row.name) {
      <div>
        <span [id]="'of-' + row.name">{{ row.words }} @if (row.more; as more) { <small>{{ more }}</small> }</span>
        <input #swatch type="color" [attr.aria-labelledby]="'of-' + row.name" [value]="now(row.name)" (input)="choose(row.name, swatch.value)" (change)="keep()">
        <input #digits class="digits" autocomplete="off" spellcheck="false" maxlength="7" [attr.aria-label]="row.words + ' in digits'" [value]="now(row.name)" (change)="write(row.name, digits)">
      </div>
    }
    <details>
      <summary>16 colours of the terminal</summary>
      <div class="sixteen">@for (one of sixteen; track one) { <input #cell type="color" [title]="inWords(one)" [attr.aria-label]="inWords(one)" [value]="look().terminal[one]" (input)="chooseInTerminal(one, cell.value)" (change)="keep()"> }</div>
    </details>
    <p class="can" role="status">{{ moved() ?? '✓ Everything can be read.' }}</p>
    @if (refused(); as words) { <p role="alert">{{ words }}</p> }
    <footer><button type="button" class="main" (click)="isFirst($event) && done.emit()">Done</button></footer>
  `,
  styles: `
    :host { display: grid; gap: 10px; }
    .back { justify-self: start; min-height: 24px; margin-left: -8px; padding: 0 8px; }
    .name { width: 100%; font-weight: 600 !important; }
    p { margin: 0; color: var(--dim); font-size: 12.5px; }
    p[role=alert] { padding: 7px 10px; border-left: 3px solid var(--ink); background: var(--field); color: var(--ink); }
    .can { min-height: 36px; }
    div { display: grid; grid-template-columns: minmax(0, 1fr) 44px 78px; align-items: center; gap: 10px; min-height: 26px; }
    small { margin-left: 6px; color: var(--dim); font-size: 12px; }
    input[type=color] { width: 44px; height: 24px !important; padding: 0 !important; border: 1px solid var(--edge) !important; border-radius: 4px !important; background: none; cursor: pointer; }
    input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
    input[type=color]::-webkit-color-swatch { border: 0; border-radius: 3px; }
    .digits { width: 78px; height: 26px !important; padding: 0 6px !important; border-color: transparent !important; background: none !important; color: var(--dim) !important; font: 12.5px var(--mono) !important; }
    .digits:is(:hover, :focus) { border-color: var(--edge) !important; color: var(--ink) !important; }
    summary { width: max-content; padding: 2px 4px; color: var(--dim); font-weight: 600; cursor: pointer; }
    summary:hover { color: var(--ink); }
    .sixteen { grid-template-columns: repeat(8, 1fr); gap: 6px; margin-top: 8px; }
    .sixteen input { width: 100%; }
  `,
})
export class MakeTheme {
  public readonly making = input.required<Making>();
  public readonly done = output();

  protected readonly few = FEW;
  protected readonly sixteen = TERMINAL_NAMES;
  protected readonly inWords = inWords;
  protected readonly isFirst = isFirst;
  protected readonly theme = linkedSignal<Theme>(() => this.making().theme);
  protected readonly look = computed(() => lookOf(this.theme()));
  /** Why it was not written down. */
  protected readonly refused = signal<string | null>(null);
  /** What the window does not show as it was chosen. */
  protected readonly moved = computed(() => {
    const names = movedIn(this.theme());
    if (names.length === 0) return null;
    return `${LIST.format(FEW.filter(({ name }) => names.includes(name)).map(({ words }) => `\u201C${words}\u201D`))} ${names.length === 1 ? 'is' : 'are'} a little lighter or darker in the window than here, so that everything can be read.`;
  });

  private readonly _looks = inject(Looks);
  private readonly _questions = inject(Questions);
  private _id: string | null = null;
  /** As the program has it. */
  private _kept: Theme | null = null;
  private _isKeeping = false;

  constructor() {
    effect(() => {
      const { id, theme } = this.making();
      [this._id, this._kept] = [id, theme];
    });
    effect(() => { this._looks.try(this.theme()); });
    // Also what was chosen a moment ago and is not written down yet. Until it is, the window does not go back to how it was before.
    inject(DestroyRef).onDestroy(() => { void this.keep().then(() => { this._looks.try(null); }); });
  }

  /** As the person has said it, or as it follows from the others. */
  protected now(name: Few): Colour {
    const theme = this.theme();
    return name === 'background' || name === 'foreground' ? theme[name] : theme.window[name] ?? this.look().window[name];
  }

  protected choose(name: Few, colour: Colour): void {
    this.theme.update((theme) => (name === 'background' || name === 'foreground' ? { ...theme, [name]: colour } : { ...theme, window: { ...theme.window, [name]: colour } }));
  }

  protected chooseInTerminal(name: TerminalName, colour: Colour): void {
    this.theme.update((theme) => ({ ...theme, terminal: { ...theme.terminal, [name]: colour } }));
  }

  /** What is no colour is not taken, and the one before stands there again. */
  protected write(name: Few, field: HTMLInputElement): void {
    const digits = field.value.trim().replace(/^#?/u, '#');
    if (SOLID.test(digits)) this.choose(name, digits);
    field.value = this.now(name);
    void this.keep();
  }

  /** A theme without a name is called as it was, and so is one that would be called like another one: nobody could tell them apart. */
  protected call(words: string): void {
    const name = themeName(words);
    if (name === '') return;
    const isTaken = (this._looks.themes()?.all ?? []).some((one) => one.choice.kind === 'own' && one.choice.id !== this._id && isSameName(one.name, name));
    this.refused.set(isTaken ? `Another one is called \u201C${name}\u201D already.` : null);
    if (!isTaken) this.theme.update((theme) => ({ ...theme, name }));
  }

  /** One after the other: what is changed meanwhile goes with the next one. */
  protected async keep(): Promise<void> {
    if (this._isKeeping) return;
    this._isKeeping = true;
    while (this._kept !== this.theme()) {
      const theme = this.theme();
      const why = await this._write(theme);
      this.refused.set(why);
      this._kept = theme;
    }
    this._isKeeping = false;
  }

  private async _write(theme: Theme): Promise<string | null> {
    const text = textOfTheme(theme);
    if (this._id !== null) return (await this._questions.ask({ kind: 'change-theme', id: this._id, text })).refused;
    const { refused, told } = await this._questions.ask({ kind: 'add-theme', text, called: theme.name, when: 'beside' });
    this._id = told?.id ?? null;
    return refused;
  }
}
