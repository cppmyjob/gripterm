import { ChangeDetectionStrategy, Component, DOCUMENT, ElementRef, inject, input, output, signal } from '@angular/core';
import { FILES_WIDTH } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { GitView } from '../git/git-view';
import { Attention } from '../look/attention';
import { Sizes } from '../settings/sizes';
import { letterOf } from '../terminals/keys';
import { ReplyLine } from '../terminals/reply-line';
import { AllFiles } from './all-files';
import { FileView } from './file-view';
import { RecentFiles } from './recent-files';
import { Sheets } from './sheets';
import { WorksIn } from './works-in';
import { Keys, isMain } from '../look/this-system';

type Tab = 'all' | 'git' | 'recent';
const TABS: readonly { readonly name: Tab; readonly words: string }[] = [{ name: 'recent', words: 'Recent' }, { name: 'all', words: 'All files' }, { name: 'git', words: 'Git' }];
const STEP = 40;
const WAYS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

/** The files of the terminal in front: where its agent works, a list, and under it the file that is open. That one can have the whole width, over the terminal: then there is a line to write to the agent, and the list is seen when somebody wants it. */
@Component({
  selector: 'g-files',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AllFiles, FileView, GitView, Keys, RecentFiles, ReplyLine, WorksIn],
  template: `
    <div class="grip" role="separator" tabindex="0" aria-orientation="vertical" aria-label="How wide the files are" [attr.aria-valuenow]="sizes.files().width" [attr.aria-valuemin]="limits.least" [attr.aria-valuemax]="limits.most"
      (pointerdown)="drag($event)" (keydown.arrowLeft)="widen(step)" (keydown.arrowRight)="widen(-step)"></div>
    @if (desk.chosen() !== null) {
      <g-works-in />
      <nav>
        <div role="tablist" aria-label="Files">
          @for (one of tabs; track one.name) { <button type="button" role="tab" [attr.aria-selected]="one.name === tab()" (click)="turn(one.name)">{{ one.words }}</button> }
        </div>
        @if (wide() && listed()) { <button type="button" class="quiet" (click)="listed.set(false)">Hide the list</button> }
        <button type="button" class="quiet" (click)="done.emit()">Close <kbd>{{ 'Alt+F' | keys }}</kbd></button>
      </nav>
      <div class="pile">
        @switch (tab()) {
          @case ('recent') { <g-recent-files /> }
          @case ('all') { <g-all-files /> }
          @case ('git') { <g-git /> }
        }
      </div>
    }
    @if (sheets.front() !== null) { <g-file-view /> }
    @if (wide()) { <g-reply (back)="sheets.widen(false)" /> }
  `,
  styles: `
    :host { position: relative; display: grid; grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); min-width: 0; min-height: 0; border-left: 1px solid var(--field); background: var(--base); }
    :host(.reads) { grid-template-rows: auto auto fit-content(38%) minmax(0, 1fr); }
    .grip { position: absolute; z-index: 2; top: 0; bottom: 0; left: -3px; width: 7px; cursor: col-resize; touch-action: none; }
    .grip:hover, .grip:focus-visible { background: var(--bar); outline: 0; }
    nav { display: flex; align-items: center; gap: 4px; padding: 0 8px 0 4px; border-bottom: 1px solid var(--field); }
    [role=tablist] { display: flex; flex: 1; gap: 2px; }
    [role=tab] { border-bottom: 2px solid transparent; border-radius: 6px 6px 0 0; background: none; color: var(--dim); }
    [role=tab][aria-selected=true] { border-bottom-color: var(--ink); color: var(--ink); }
    .pile { min-height: 0; overflow-y: auto; }
    :host(.reads) .pile { border-bottom: 1px solid var(--field); }
    /* Its place is the same when the lists are not there. */
    :host(.reads:not(.wide)) g-file-view { grid-row: 4; }

    :host(.wide) { grid-template: auto minmax(0, 1fr) auto / auto minmax(0, 1fr); border-left: 0; }
    :host(.wide) :is(.grip, g-works-in) { display: none; }
    :host(.wide) :is(nav, g-reply) { grid-column: 1 / -1; }
    /* F6 goes into the list also when nobody sees it, and then it is seen. */
    :host(.wide) .pile { width: 0; border: 0; }
    :host(.wide.listed) .pile, :host(.wide) .pile:focus-within { width: 340px; border-right: 1px solid var(--field); }
  `,
  host: { '(keydown)': 'pressed($event)', '[class.reads]': 'sheets.front() !== null', '[class.wide]': 'wide()', '[class.listed]': 'listed()' },
})
export class FilesPanel {
  /** The file in front lies over the terminal. */
  public readonly wide = input.required<boolean>();
  public readonly done = output();

  protected readonly desk = inject(Desk);
  protected readonly sheets = inject(Sheets);
  protected readonly tabs = TABS;
  protected readonly tab = signal<Tab>('recent');
  /** Beside a file that has the whole width. */
  protected readonly listed = signal(false);
  protected readonly step = STEP;
  protected readonly limits = FILES_WIDTH;
  protected readonly sizes = inject(Sizes);

  private readonly _attention = inject(Attention);
  private readonly _document = inject(DOCUMENT);
  private readonly _place = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected turn(tab: Tab): void {
    this.tab.set(tab);
    this.listed.set(true);
  }

  protected widen(by: number): void {
    this.sizes.pull(this.sizes.files().width + by);
    this.sizes.arrange({});
  }

  protected drag(event: PointerEvent): void {
    event.preventDefault();
    const from = event.clientX;
    const wide = this.sizes.files().width;
    // The whole window may be drawn larger or smaller, and the mouse does not know of that.
    const scale = this._place.getBoundingClientRect().width / this._place.offsetWidth || 1;
    const letGo = new AbortController();
    this._document.addEventListener('pointermove', ({ clientX }: PointerEvent) => { this.sizes.pull(wide + (from - clientX) / scale); }, { signal: letGo.signal });
    for (const end of ['pointerup', 'pointercancel'] as const) {
      this._document.addEventListener(end, () => {
        letGo.abort();
        this.sizes.arrange({});
      }, { signal: letGo.signal });
    }
  }

  protected pressed(event: KeyboardEvent): void {
    const [pile, reply] = ['.pile', 'g-reply'].map((part) => (event.target instanceof Element ? event.target.closest(part) : null));
    if (pile) this._walk(pile, event);
    // The words stay, and the file goes: as everywhere in it.
    if (reply && event.key === 'Escape') this.sheets.shut();
    if (isMain(event) && !event.altKey && !event.shiftKey && letterOf(event) === 's') this.sheets.saveFront();
  }

  /** The arrows go from one line of the list to the next, and Escape leads back to the terminal. */
  private _walk(pile: Element, event: KeyboardEvent): void {
    if (event.key === 'Escape') this._attention.toTheTerminal();
    const step = WAYS[event.key];
    if (step === undefined) return;
    const lines = [...pile.querySelectorAll<HTMLElement>('button, input')];
    event.preventDefault();
    lines[lines.indexOf(this._document.activeElement as HTMLElement) + step]?.focus();
  }
}
