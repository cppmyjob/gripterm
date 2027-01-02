import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, inject, input, output, untracked } from '@angular/core';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { WhichFile } from '../look/which-file';
import type { Acts } from './document';
import { type Lines, lineAt, markedLines } from './lines';
import { type Drawn, drawRemarks, markedIn, remarkAt, wipeRemarks } from './remarks/in-a-document';
import type { Placed } from './remarks/remarks';
import type { Marked, OnTheScreen } from './remarks/words-in';
import { Sizes } from '../settings/sizes';

/** Somewhere in a file. */
export interface Place {
  readonly path: string;
  readonly line: number | null;
}

/** A document as it is meant to be read. Written by somebody else while a person reads, it stays where it is. */
@Component({
  selector: 'g-document',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: { class: 'sheet', tabindex: '0', role: 'document', '(scroll)': 'moved.emit(top())', '(click)': 'press($event)', '(pointermove)': 'over($event)' },
})
export class DocumentView {
  public readonly path = input.required<string>();
  public readonly text = input.required<string>();
  /** The first line in sight, when it is opened. */
  public readonly from = input(1);
  /** Goes there, whenever somebody has named a line. */
  public readonly goal = input<{ readonly line: number } | null>(null);
  /** What the person has noted in it. */
  public readonly remarks = input<readonly Placed[]>([]);
  /** What they are writing about now. */
  public readonly begun = input<Marked | null>(null);
  /** They want to see this one. */
  public readonly looked = output<{ readonly id: number; readonly beside: DOMRect }>();
  /** It is at that line now. */
  public readonly arrived = output();
  public readonly tick = output<{ readonly line: number; readonly on: boolean }>();
  public readonly open = output<Place>();
  /** The first line in sight is another one now. */
  public readonly moved = output<number>();

  private readonly _place = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _questions = inject(Questions);
  private readonly _desk = inject(Desk);
  private readonly _which = inject(WhichFile);
  private readonly _sizes = inject(Sizes);
  /** The numbers of the remarks stand beside a text that may become narrower, or grow when a picture has come. */
  private readonly _room = new ResizeObserver(() => { if (this._drawn.length > 0) this._mark(); });
  /** Those that were found, by the address the document has for them. A picture does not vanish while the document is drawn anew. */
  private readonly _pictures = new Map<string, string>();
  /** The piece the person has pressed the last begins there. */
  private _pressed: number | null = null;
  private _isNew = true;
  private _gone = false;
  private _drawn: readonly Drawn[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this._gone = true;
      this._room.disconnect();
      wipeRemarks();
    });
    afterRenderEffect(() => {
      this.remarks();
      this.begun();
      this._sizes.scale();
      if (!this._isNew) untracked(() => { this._mark(); });
    });
    afterRenderEffect(() => {
      const text = this.text();
      untracked(() => { void this._draw(text); });
    });
    afterRenderEffect(() => {
      const goal = this.goal();
      if (goal !== null && !this._isNew) this._goTo(goal.line);
    });
  }

  /** Where the person is in the text: what they have marked, or the piece they have pressed the last. Null when the keyboard is somewhere else. */
  public lines(): Lines | null {
    if (!this._place.contains(this._place.ownerDocument.activeElement)) return null;
    return markedLines(this._place) ?? (this._pressed === null ? null : [this._pressed, this._pressed]);
  }

  /** What they have marked, for a word about it. */
  public marked(): OnTheScreen | null {
    return markedIn(this._place, this.text());
  }

  /** Nothing is marked any more. */
  public unmark(): void {
    this._place.ownerDocument.getSelection()?.collapseToEnd();
  }

  protected press(event: MouseEvent): void {
    const target = event.target as Element;
    this._pressed = lineAt(target);
    // What leads somewhere goes on doing that, and whoever marks something does not want to see what is there.
    if (target.closest('button, input') !== null || this._place.ownerDocument.getSelection()?.isCollapsed === false) return;
    const { placed, range = null } = remarkAt(this._drawn, event) ?? {};
    if (placed !== undefined && range !== null) this.looked.emit({ id: placed.remark.id, beside: range.getBoundingClientRect() });
  }

  /** The browser shows that beside the mouse. */
  protected over(event: MouseEvent): void {
    this._place.title = this._drawn.length === 0 ? '' : remarkAt(this._drawn, event)?.placed.remark.words ?? '';
  }

  /** The first line of the text that is in sight. By the place on the page: a row of a table counts from its table. */
  protected top(): number {
    const { top } = this._place.getBoundingClientRect();
    return this._lines().findLast(({ block }) => block.getBoundingClientRect().top <= top)?.line ?? 1;
  }

  private async _draw(text: string): Promise<void> {
    const { drawDocument } = await import('./document');
    // Another text may have come while the library was on its way.
    if (this._gone || text !== untracked(this.text)) return;
    const top = this._place.scrollTop;
    this._place.replaceChildren(...drawDocument(text, this._acts()));
    // That piece may begin in another line of this text.
    this._pressed = null;
    this._place.scrollTop = top;
    if (this._isNew) this._begin();
    this._mark();
    this._room.disconnect();
    for (const one of [this._place, ...this._place.children]) this._room.observe(one);
    void this._markFiles();
    for (const words of this._place.querySelectorAll<HTMLElement>('[data-picture]')) void this._findPicture(words, words.dataset.picture ?? '');
  }

  private _begin(): void {
    this._isNew = false;
    const [goal, from] = [untracked(this.goal), untracked(this.from)];
    if (goal !== null) this._goTo(goal.line);
    else if (from > 1) this._show(from, 'start');
  }

  private _mark(): void {
    const looks = (id: number, beside: DOMRect): void => { this.looked.emit({ id, beside }); };
    this._drawn = untracked(() => drawRemarks(this._place, { all: this.remarks(), begun: this.begun(), scale: this._sizes.scale(), looks }));
  }

  private _acts(): Acts {
    return {
      tick: (line, on) => { this.tick.emit({ line, on }); },
      open: (words, line, event) => { void this._find([words]).then(([files = []]) => { this._ask(words, files, line, event); }); },
      visit: (address) => { void this._questions.ask({ kind: 'elsewhere', what: 'browser', path: address, line: null }); },
    };
  }

  private _ask(words: string, files: readonly string[], line: number | null, { clientX: x, clientY: y }: MouseEvent): void {
    this._which.ask({ words, files, x, y, choose: (path) => { this.open.emit({ path, line }); } });
  }

  /** The blocks of the document with the lines they begin in, counted from one. */
  private _lines(): readonly { readonly block: HTMLElement; readonly line: number }[] {
    return [...this._place.querySelectorAll<HTMLElement>('[data-line]')].map((block) => ({ block, line: Number(block.dataset.line) + 1 }));
  }

  private _goTo(line: number): void {
    this._show(line, 'center');
    this.arrived.emit();
  }

  private _show(line: number, where: 'center' | 'start'): void {
    this._lines().findLast((one) => one.line <= line)?.block.scrollIntoView({ block: where });
  }

  private async _find(words: readonly string[]): Promise<readonly (readonly string[])[]> {
    const terminal = this._desk.chosen();
    return terminal === null || words.length === 0 ? [] : (await this._questions.ask({ kind: 'find', terminal: terminal.address, document: this.path(), words, everywhere: false })).told?.files ?? [];
  }

  /** Words that are the path of a file lead there. */
  private async _markFiles(): Promise<void> {
    const all = [...this._place.querySelectorAll<HTMLElement>('code[data-path]')];
    const found = await this._find(all.map(({ dataset }) => dataset.path ?? ''));
    for (const [at, code] of all.entries()) {
      const files = found[at] ?? [];
      if (files.length === 0) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'link';
      button.title = files.join('\n');
      code.replaceWith(button);
      button.append(code);
      button.addEventListener('click', (event) => { this._ask(code.textContent, files, code.dataset.at === undefined ? null : Number(code.dataset.at), event); });
    }
  }

  private async _findPicture(words: HTMLElement, address: string): Promise<void> {
    const picture = document.createElement('img');
    picture.alt = words.textContent;
    picture.title = words.title;
    const known = this._pictures.get(address);
    if (known !== undefined) {
      picture.src = known;
      words.replaceWith(picture);
    }
    const { told } = await this._questions.ask({ kind: 'picture', document: this.path(), address });
    if (told === null) return;
    // It is drawn by the browser as a picture, and a picture runs nothing and fetches nothing.
    picture.src = `data:${told.picture.type};base64,${told.picture.data}`;
    this._pictures.set(address, picture.src);
    if (known === undefined) words.replaceWith(picture);
  }
}
