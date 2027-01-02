import { ChangeDetectionStrategy, Component, DOCUMENT, afterRenderEffect, inject, input, output, signal } from '@angular/core';
import { FILES_WIDTH } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { GitView } from '../git/git-view';
import { Attention } from '../look/attention';
import { Edge } from '../look/edge';
import { Sizes } from '../settings/sizes';
import { letterOf } from '../terminals/keys';
import { ReplyLine } from '../terminals/reply-line';
import { AllFiles } from './all-files';
import { FileView } from './file-view';
import { RecentFiles } from './recent-files';
import { Remarks } from './remarks/remarks';
import { Sheets } from './sheets';
import { WorksIn } from './works-in';
import { Keys, isMain } from '../look/this-system';

type Tab = 'all' | 'git' | 'recent';
const TABS: readonly { readonly name: Tab; readonly words: string }[] = [{ name: 'recent', words: 'Recent' }, { name: 'all', words: 'All files' }, { name: 'git', words: 'Git' }];
const WAYS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

/** The files of the terminal in front: where its agent works, a list, and under it the file that is open. That one can have the whole width, over the terminal: then there is a line to write to the agent, and the list is seen when somebody wants it. That line is there too when something is noted in the file. */
@Component({
  selector: 'g-files',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AllFiles, Edge, FileView, GitView, Keys, RecentFiles, ReplyLine, WorksIn],
  template: `
    <g-edge class="grip" label="How wide the files are" [width]="sizes.files().width" [limits]="limits" (pulled)="sizes.pull($event)" (letGo)="sizes.arrange({})" />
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
    @if (wide() || remarks.here().length > 0) { <g-reply [wide]="wide()" (back)="sheets.widen(false)" /> }
  `,
  styles: `
    :host { position: relative; display: grid; grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); min-width: 0; min-height: 0; border-left: 1px solid var(--field); background: var(--base); }
    :host(.reads) { grid-template-rows: auto auto fit-content(38%) minmax(0, 1fr) auto; }
    nav { display: flex; align-items: center; gap: 4px; padding: 0 8px 0 4px; border-bottom: 1px solid var(--field); }
    [role=tablist] { display: flex; flex: 1; gap: 2px; }
    [role=tab] { border-bottom: 2px solid transparent; border-radius: 6px 6px 0 0; background: none; color: var(--dim); }
    [role=tab][aria-selected=true] { border-bottom-color: var(--ink); color: var(--ink); }
    .pile { min-height: 0; overflow-y: auto; }
    :host(.reads) .pile { border-bottom: 1px solid var(--field); }
    /* Its place is the same when the lists are not there. */
    :host(.reads:not(.wide)) g-file-view { grid-row: 4; }
    :host(.reads:not(.wide)) g-reply { grid-row: 5; }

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
  protected readonly remarks = inject(Remarks);
  protected readonly tabs = TABS;
  protected readonly tab = signal<Tab>('recent');
  /** Beside a file that has the whole width. */
  protected readonly listed = signal(false);
  protected readonly limits = FILES_WIDTH;
  protected readonly sizes = inject(Sizes);

  private readonly _attention = inject(Attention);
  private readonly _document = inject(DOCUMENT);

  constructor() {
    let wasWide = false;
    // The list goes when the file takes the whole width. Somebody who has just pressed a line of it goes on in the file: otherwise it would go only when they press there, and the text would move away under their mouse.
    afterRenderEffect(() => {
      const isWide = this.wide();
      if (isWide && !wasWide && this._document.activeElement?.closest('g-files .pile')) this._attention.toTheFile();
      wasWide = isWide;
    });
  }

  protected turn(tab: Tab): void {
    this.tab.set(tab);
    this.listed.set(true);
  }

  protected pressed(event: KeyboardEvent): void {
    const [pile, reply] = ['.pile', 'g-reply'].map((part) => (event.target instanceof Element ? event.target.closest(part) : null));
    if (pile) this._walk(pile, event);
    // The words stay, and the file goes: as everywhere in it.
    if (reply && event.key === 'Escape') {
      this.sheets.shut();
      this._attention.toTheTerminal();
    }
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
