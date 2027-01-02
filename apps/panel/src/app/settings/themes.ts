import { ChangeDetectionStrategy, Component, computed, inject, output, signal, untracked } from '@angular/core';
import { type Theme, copyOf, freeThemeName, themeIn } from '@gripterm/core';
import type { ThemeView } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { bringsFiles } from '../files/carried';
import { Exports } from '../look/exports';
import { Looks } from '../look/looks';
import { binName } from '../look/this-system';
import { isFirst } from '../terminals/presses';
import { BringThemes, ThemesFromOthers } from './bring-themes';
import { ThemePicture } from './theme-picture';

/** A theme in the hands of the person. */
export interface Making {
  /** The name of its file; null as long as there is none. */
  readonly id: string | null;
  readonly theme: Theme;
  /** What it was in the beginning, when it is a copy. */
  readonly from: string | null;
}

/** All themes as small windows. Whoever presses one has it at once, in the whole window. */
@Component({
  selector: 'g-themes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BringThemes, ThemePicture],
  providers: [ThemesFromOthers],
  template: `
    <h3 id="themes">Theme</h3>
    @if (looks.themes(); as themes) {
      @if (themes.says; as words) { <p class="note" role="status">{{ words }}</p> }
      <div class="tiles" role="group" aria-labelledby="themes">
        @for (one of seen(); track one.choice.kind + one.choice.id) {
          <button type="button" class="tile" [attr.aria-pressed]="one === chosen()" (click)="isFirst($event) && choose(one)">@if (one.small; as colours) { <g-theme-picture [colours]="colours" /> }<span>{{ one.name }}</span></button>
        }
        <button type="button" class="tile" title="A copy of this one, to choose its colours yourself" (click)="isFirst($event) && begin()"><i aria-hidden="true">+</i><span>Make your own</span></button>
      </div>
      @for (one of broken(); track one.choice.id) { <p class="note" role="alert">Nobody can read {{ one.choice.id }}.json{{ one.small === null ? '' : ', so it looks as before' }}. {{ one.wrong?.line === null ? '' : 'Line ' + one.wrong?.line + ': ' }}{{ one.wrong?.why }}</p> }
      @if (chosen(); as now) {
        <div class="deeds">
          <b>{{ now.name }}</b>
          @if (now.choice.kind === 'own') { <button type="button" (click)="isFirst($event) && change(now)">Change…</button> }
          <button type="button" aria-haspopup="menu" (click)="isFirst($event) && give(now, $event)">Export…</button>
          @if (now.choice.kind === 'own') { <button type="button" class="quiet" [title]="'Its file goes to the ' + binName()" (click)="isFirst($event) && drop(now)">Take it away</button> }
        </div>
      }
      @if (hasTurned()) { <p class="note" role="status">The agents that run go on as they have begun. Each draws for the new paper when it is started the next time.</p> }
      @if (said(); as words) { <p class="note" role="status">{{ words }}</p> }
      @if (others.isOpen()) { <g-bring-themes /> } @else {
        <div class="deeds"><p>Somebody has given you one? Drop its file here. Schemes of Windows Terminal work as they are.</p><button type="button" (click)="isFirst($event) && others.isOpen.set(true)">Import…</button></div>
      }
    }
  `,
  styles: `
    :host { display: grid; gap: 10px; border-radius: 6px; }
    :host(.over) { box-shadow: 0 0 0 2px var(--ink); }
    h3 { margin: 4px 0 0; font: 600 15px/1.3 var(--text); }
    .tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 10px; margin: 0 -6px; }
    .tile { display: grid; gap: 5px; justify-items: center; min-width: 0; padding: 5px 5px 6px; border: 2px solid transparent; border-radius: 8px; background: none; font-weight: 400; }
    .tile:hover { background: var(--field); }
    .tile[aria-pressed=true] { border-color: var(--ink); font-weight: 600; }
    .tile span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tile i { display: grid; place-items: center; width: 100%; height: 61px; border: 1px dashed var(--edge); border-radius: 5px; color: var(--dim); font: 20px/1 var(--text); }
    .deeds { display: flex; align-items: center; gap: 6px; }
    .deeds b { flex: 1; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .deeds button { flex: none; }
    p { flex: 1; margin: 0; color: var(--dim); font-size: 12.5px; }
    .note { padding: 7px 10px; border-left: 3px solid var(--ink); background: var(--field); color: var(--ink); overflow-wrap: anywhere; user-select: text; }
  `,
  host: { '[class.over]': 'isOver()', '(dragover)': 'over($event)', '(dragleave)': 'isOver.set(false)', '(drop)': 'take($event)' },
})
export class Themes {
  /** The person wants to choose its colours. */
  public readonly make = output<Making>();

  protected readonly looks = inject(Looks);
  protected readonly others = inject(ThemesFromOthers);
  protected readonly isFirst = isFirst;
  protected readonly binName = binName;
  /** Files are over it, and it would take them. */
  protected readonly isOver = signal(false);
  /** What has come of the last thing the person has done here. */
  protected readonly said = signal<string | null>(null);
  /** One that nobody could ever read has no colours to show. */
  protected readonly seen = computed(() => this._all().filter(({ small }) => small !== null));
  protected readonly broken = computed(() => this._all().filter(({ wrong }) => wrong !== null));
  protected readonly chosen = computed(() => { const choice = this.looks.themes()?.choice; return this._all().find(({ choice: { kind, id } }) => kind === choice?.kind && id === choice.id) ?? null; });

  /** Somebody runs who has begun on dark paper, and now it is light, or the other way round. */
  protected readonly hasTurned = computed(() => this.looks.now().isLight !== this._wasLight && this._desk.terminals().some(({ state }) => state.kind !== 'stopped'));

  private readonly _all = computed(() => this.looks.themes()?.all ?? []);
  private readonly _desk = inject(Desk);
  private readonly _wasLight = untracked(inject(Looks).now).isLight;
  private readonly _connection = inject(CONNECTION);
  private readonly _questions = inject(Questions);
  private readonly _exports = inject(Exports);

  protected choose({ choice }: ThemeView): void {
    this.said.set(null);
    this._connection.send({ kind: 'look', theme: choice });
  }

  /** It begins as what the window is now. */
  protected begin(): void {
    const names = this._all().flatMap(({ choice, name }) => (choice.kind === 'own' ? [name] : []));
    this.make.emit({ id: null, theme: copyOf(this.looks.now(), freeThemeName('My theme', names)), from: this.chosen()?.name ?? null });
  }

  /** Its file may have been written by hand, so that is read again. */
  protected async change({ choice }: ThemeView): Promise<void> {
    const { refused, told } = await this._questions.ask({ kind: 'theme', theme: choice });
    const read = told === null ? null : themeIn(told.text, choice.id);
    if (read !== null && 'theme' in read) this.make.emit({ id: choice.id, theme: read.theme, from: null });
    else this.said.set(refused ?? 'Nobody can read its file now. Mend that first.');
  }

  protected give({ choice, name }: ThemeView, { currentTarget }: Event): void {
    this._exports.ask({ what: choice, name, beside: currentTarget as Element, tells: (words) => { this.said.set(words); } });
  }

  protected async drop({ choice: { id }, name }: ThemeView): Promise<void> {
    const { refused } = await this._questions.ask({ kind: 'drop-theme', id });
    this.said.set(refused ?? `\u201C${name}\u201D is in the ${binName()}.`);
  }

  protected over(event: DragEvent): void {
    if (!bringsFiles(event)) return;
    event.preventDefault();
    this.isOver.set(true);
  }

  protected take(event: DragEvent): void {
    this.isOver.set(false);
    const files = [...event.dataTransfer?.files ?? []];
    if (files.length === 0) return;
    event.preventDefault();
    void this.others.open(files);
  }
}
