import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, output, signal } from '@angular/core';
import type { Address } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { bringsFiles } from '../files/carried';
import { Sizes } from '../settings/sizes';
import { isFirst } from '../terminals/presses';
import { Board } from './board';
import { Bringing } from './bringing';
import { ByKeys } from './by-keys';
import { CardView } from './card';
import { isOnlyClosed } from './cards';
import { inCounts } from './columns';
import { Carry } from './carry';
import { CarryRow } from './carry-row';
import { Flows } from './flows';
import { glides } from './glide';
import { Lane } from './lane';
import { Menu } from './menu';
import { Moves } from './moves';
import { NewWorkflow } from './new-workflow';
import { Note } from './note';
import { WorkflowFile } from './workflow-file';

const many = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`;

/** All workflows of the person at once: at which stage each of their terminals stands. It lies over the list, the terminal and the files, and none of them moves for it. */
@Component({
  selector: 'g-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardView, Lane, NewWorkflow, Note, WorkflowFile],
  template: `
    <div class="rolls" #rolls (scroll)="board.scrolledTo = rolls.scrollTop">
      <div class="tools"><h2>Board</h2><p>{{ counts() }}</p>@if (awaited(); as whom) { <button type="button" class="quiet" title="From one to the next" (click)="isFirst($event) && toNextAwaited()">You wait for {{ whom }}</button> }@if (!isBringing()) { <button type="button" class="main" title="Write its stages, paste a text that has them, or open a file" (click)="isFirst($event) && bringing.isWanted.set(true)">New workflow</button> }</div>
      @if (isBringing()) { <g-new-workflow /> }
      @for (lane of board.lanes(); track lane.id) { <g-lane [lane]="lane" (enters)="enters.emit($event)" /> }
      <section class="loose" data-lane="" aria-label="In no workflow">
        <header><h3>In no workflow</h3><p>{{ hint() }}</p></header>
        <ul data-cell="" [class.hot]="isHot()">
          @for (card of loose(); track card.number) { <li><g-card [card]="card" (enters)="enters.emit($event)" /></li> } @empty { <li class="nobody">{{ board.cards().length === 0 ? 'There are no terminals.' : 'Every terminal stands at a stage. Drag one here to take it out.' }}</li> }
        </ul>
      </section>
    </div>
    @if (shown(); as lane) { <g-workflow-file [lane]="lane" /> }
    @if (rows.gap(); as gap) { <i class="gap row" [style.left.px]="gap.left / scale()" [style.top.px]="gap.top / scale()" [style.width.px]="gap.width / scale()"></i> }
    @if (rows.ghost(); as ghost) { <b class="held" aria-hidden="true" [style.left.px]="ghost.at.x / scale()" [style.top.px]="ghost.at.y / scale()">{{ ghost.name }}</b> }
    @if (carry.target()?.gap; as gap) { <i class="gap" [style.left.px]="gap.left / scale()" [style.top.px]="gap.top / scale()" [style.width.px]="gap.width / scale()" [style.height.px]="gap.height / scale()"></i> }
    @if (carry.ghost(); as ghost) { <g-card class="ghost" aria-hidden="true" [card]="ghost.card" [style.left.px]="ghost.left / scale()" [style.top.px]="ghost.top / scale()" [style.width.px]="ghost.width / scale()" /> }
    <g-note />
  `,
  styles: `
    :host { position: relative; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); min-width: 0; min-height: 0; background: var(--base); outline: 0; isolation: isolate; }
    :host(:has(g-workflow-file)) { grid-template-columns: minmax(0, 1fr) minmax(0, 380px); }
    /* A file is let go here, and its stages come to the board. */
    :host(.drops)::after { position: absolute; z-index: 3; inset: 0; box-shadow: inset 0 0 0 2px var(--ink); content: ''; pointer-events: none; }
    .rolls { overflow: hidden auto; padding: 0 16px 20px; scrollbar-width: thin; scrollbar-color: var(--pick) transparent; }
    .tools { display: flex; align-items: center; gap: 10px; min-height: 48px; }
    .tools .main { margin-left: auto; }
    h2 { margin: 0; font: 600 16px/1.3 var(--text); }
    p { margin: 0; color: var(--dim); font-size: 13px; }
    .loose { padding: 6px 12px 8px 10px; border-radius: 10px; background: var(--side); }
    header { display: flex; align-items: center; gap: 10px; min-height: 34px; padding-left: 10px; }
    h3 { margin: 0; font: 600 15px/1.3 var(--text); }
    ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 216px), 1fr)); gap: 6px 8px; align-content: start; align-items: start; min-height: 39px; margin: 0; padding: 2px 2px 8px 10px; list-style: none; }
    li { min-width: 0; }
    .hot { border-radius: 6px; background: var(--veil-thin); box-shadow: inset 0 0 0 1.5px var(--ink); }
    .nobody { grid-column: 1 / -1; padding: 6px 0; color: var(--dim); font-size: 13px; }
    .gap { position: fixed; z-index: 1; border-radius: 2px; background: var(--ink); pointer-events: none; }
    .ghost { position: fixed; z-index: 2; margin: 0; cursor: grabbing; pointer-events: none; rotate: 1.5deg; box-shadow: 0 16px 34px var(--shade-carried); }
    .row { height: 3px; }
    /* A workflow or a stage: its name beside the mouse. */
    .held { position: fixed; z-index: 2; max-width: 320px; margin: -15px 0 0 12px; padding: 5px 12px; overflow: hidden; border: 1px solid var(--bar); border-radius: 8px; background: var(--side); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; pointer-events: none; box-shadow: 0 16px 34px var(--shade-carried); }
    :host(:has(.ghost, .held)) { cursor: grabbing; }
    g-note { position: absolute; right: 16px; bottom: 14px; max-width: calc(100% - 32px); }
  `,
  host: {
    role: 'region', tabindex: '-1', 'aria-label': 'Board',
    '(document:keydown)': 'pressed($event)', '(document:keyup.shift)': 'keys.letGo()', '(focusout)': 'gone($event)', '[class.drops]': 'isOver()', '(dragover)': 'over($event)', '(dragleave)': 'isOver.set(false)', '(drop)': 'take($event)', '(pointermove)': 'board.moves()', '(pointerleave)': 'board.rests()',
  },
})
export class BoardView {
  public readonly enters = output<Address>();

  protected readonly board = inject(Board);
  protected readonly moves = inject(Moves);
  protected readonly carry = inject(Carry);
  protected readonly rows = inject(CarryRow);
  protected readonly menu = inject(Menu);
  protected readonly keys = inject(ByKeys);
  protected readonly bringing = inject(Bringing);
  protected readonly isFirst = isFirst;
  /** Without any workflow the board begins with that. */
  protected readonly isBringing = computed(() => this.bringing.isWanted() || this.board.lanes().length === 0);
  /** The workflow whose file is seen beside the board. */
  protected readonly shown = computed(() => this.board.lanes().find(({ id }) => id === this._flows.shown()) ?? null);
  /** Somebody drags a file over the board. */
  protected readonly isOver = signal(false);
  protected readonly scale = inject(Sizes).scale;
  protected readonly loose = computed(() => this.board.cards().filter(({ at }) => at === null));
  protected readonly counts = computed(() => `${many(this._desk.terminals().length, 'terminal')}, ${many(this.board.lanes().length, 'workflow')}`);
  /** A card would go into no workflow that is let go now. A closed one cannot. */
  protected readonly isHot = computed(() => { const ghost = this.carry.ghost(); return this.carry.target()?.at === null && ghost !== null && !isOnlyClosed(ghost.card); });
  protected readonly hint = computed(() => (this.loose().length > 0 && this.board.lanes().some(({ workflow }) => workflow !== null) ? 'Drag one to a stage' : ''));

  /** "PM 2, QA": whom the person waits for. */
  protected readonly awaited = computed(() => inCounts(this.board.cards()));

  private readonly _desk = inject(Desk);
  private readonly _flows = inject(Flows);

  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    // It was to lead them away from the board, and they have left that themselves.
    this.moves.opened.set(null);
    glides(this._host, () => this.board.stands());
    afterNextRender(() => {
      const rolls = this._host.querySelector('.rolls');
      if (rolls !== null) rolls.scrollTop = this.board.scrolledTo;
      // Without a card that has the keyboard the arrows are heard from here.
      if (!this._host.contains(document.activeElement)) this._host.focus({ preventScroll: true });
    });
    effect(() => {
      const opened = this.moves.opened();
      if (opened !== null) this.enters.emit(opened);
    });
    // Whatever was begun there has come to an end when they are somewhere else.
    inject(DestroyRef).onDestroy(() => {
      this.carry.drop();
      this.rows.drop();
      this.keys.letGo();
      this.menu.asked.set(null);
      this.moves.asking.set(null);
      this.moves.leaveUnnamed();
    });
  }

  /** Also when nobody has the keyboard: the card that had it may have left the board. */
  protected pressed(event: KeyboardEvent): void {
    const isHere = event.target === document.body || (event.target instanceof Node && this._host.contains(event.target));
    if (isHere && this.keys.pressed(event)) event.preventDefault();
  }

  /** Dropped on a terminal a file is its path. Here it is a workflow. */
  protected over(event: DragEvent): void {
    if (!bringsFiles(event)) return;
    event.preventDefault();
    this.isOver.set(true);
  }
  protected take(event: DragEvent): void {
    this.isOver.set(false);
    const [file] = event.dataTransfer?.files ?? [];
    if (file === undefined) return;
    event.preventDefault();
    void this.bringing.open(file);
    for (const rolls of this._host.querySelectorAll('.rolls')) rolls.scrollTop = 0;
  }

  /** From one card that waits for somebody to the next one, round and round. */
  protected toNextAwaited(): void {
    const all = this.board.cards().filter(({ awaits }) => awaits.length > 0);
    const next = all[(all.findIndex(({ number }) => number === this.board.chosen()) + 1) % all.length];
    if (next !== undefined) this.board.show(next);
  }

  /** The window is another one, and nobody hears any more that Shift is let go. */
  protected gone({ relatedTarget }: FocusEvent): void {
    if (relatedTarget === null && !document.hasFocus()) this.keys.letGo();
  }
}
