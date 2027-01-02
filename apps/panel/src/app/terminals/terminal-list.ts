import { ChangeDetectionStrategy, Component, type ElementRef, computed, inject, linkedSignal, output, signal, viewChildren } from '@angular/core';
import { type Address, LIST_WIDTH, beforeAt, groupOf, isUnder, keyOf, movedTo, needsThePerson, reasonShown, sameAddress } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Board } from '../board/board';
import { Desk } from '../desk/desk';
import { Edge } from '../look/edge';
import { Sizes } from '../settings/sizes';
import { IntoSight } from './into-sight';
import { Names } from './names';
import { isFirst } from './presses';
import { FINISHED, hasHeard, inOneRow, inWords, startedWith, toHear, whenItHears } from './words';
import { WHERE_IT_WAITS, waitingInTheList } from './waits';
import { Keys, keysOf } from '../look/this-system';

/** What the browser is told that somebody drags. Nobody but this list knows it, so no field takes it for a text. */
const A_TERMINAL = 'application/x-gripterm-terminal';
/** A mouse that has not moved for so long rests. */
const RESTS_AFTER_MS = 2000;

/** What is on its way to an agent, line by line, by its terminal. */
type News = ReadonlyMap<string, readonly { readonly words: string; readonly title: string }[]>;

/** What can be done with something in the list, as buttons below the row it is about. */
interface Offers {
  /** The mark of this terminal can be taken off. */
  readonly leave: { readonly key: string; readonly words: string } | null;
  /** Below the last one of its group: so many of them can be closed together, and what the person has not seen of them. */
  readonly gather: { readonly key: string; readonly words: string } | null;
}

/** Everybody at once: who works, who waits and for how long. In the order the person gives them. */
@Component({
  selector: 'g-terminal-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Edge, IntoSight, Keys, Names],
  template: `
    <g-edge label="How wide the list is" [width]="sizes.list().width" [limits]="limits" [isRight]="true" (pulled)="sizes.pullList($event)" (letGo)="sizes.arrangeList({})" />
    <h2 id="terminals">Terminals</h2>
    <g-names (choose)="choose.emit($event)" (givesBack)="givesBack.emit()" />
    <ol aria-labelledby="terminals">
      @for (terminal of listed(); track keyOf(terminal.address); let place = $index) {
        @let number = desk.mains().indexOf(terminal) + 1;
        <li #row draggable="true" [class.under]="number === 0" [class.lifted]="isLifted(terminal)" [class.gap]="gap() === place" [class.gap-after]="$last && gap() === place + 1" (dragstart)="lift($event, terminal)" (dragend)="letGo()">
          @let words = below().get(keyOf(terminal.address));
          @let says = inWords(terminal, desk.clock(), words !== undefined || number === 0);
          <button type="button" class="row" [gIntoSight]="terminal === desk.chosen()" [attr.aria-current]="terminal === desk.chosen()" [attr.data-state]="terminal.state.kind" [class.marked]="reasonShown(terminal) !== null" [class.calls]="needsThePerson(terminal)" [class.finished]="says.word === FINISHED" [title]="terminal.name + ' (t' + terminal.address.number + ')' + (terminal.works === null ? '' : '\n' + startedWith(terminal))" (click)="isFirst($event) && choose.emit(terminal.address)">
            @if (number > 0) { <span class="place">{{ number }}</span> }
            <span class="name">{{ terminal.name }}</span>
            @let agent = desk.agentOf(terminal.agent);
            @if (agent.mark; as mark) {
              <span class="agent mark" role="img" [attr.aria-label]="agent.title" [title]="agent.title" [style.background]="mark.ground" [style.color]="mark.ink">{{ mark.letters }}</span>
            } @else {
              <span class="agent">{{ agent.title }}</span>
            }
            <span class="says">
              <span class="now">
                <span class="state">{{ number > 0 ? says.word : inOneRow(says.word) }}</span>
                @if (number > 0) { @if (stages().get(terminal.address.number); as stage) { <span class="at" [title]="'It stands at \u201C' + stage + '\u201D'"><em>{{ stage }}</em></span> } }
                @if (terminal.note; as note) { <span class="note">{{ note }}</span> }
              </span>
              @if (number > 0 && terminal.works !== null) { <span class="works" [title]="startedWith(terminal)">{{ terminal.works }}</span> }
            </span>
            <span class="time">{{ says.time }}</span>
            @if (words) { <span class="words">{{ words }}</span> }
            @for (line of news().get(keyOf(terminal.address)); track $index) { <span class="hears" [title]="line.title">{{ line.words }}</span> }
          </button>
          @if (offers().leave; as leave) {
            @if (leave.key === keyOf(terminal.address)) {
              <button type="button" class="offer" [gIntoSight]="true" title="Takes the mark off the list. The agent hears nothing of it. When you answer the mark goes by itself" (mousedown)="$event.preventDefault()" (click)="leaveIt($event, terminal.address)">{{ leave.words }} <kbd>{{ 'Alt+S' | keys }}</kbd></button>
            }
          }
        </li>
        @if (offers().gather; as gather) {
          @if (gather.key === keyOf(terminal.address)) {
            <li class="gather"><button type="button" class="offer" [title]="'Closes those of this group whose work is done. ' + keysOf('Alt+Z') + ' brings them back'" (mousedown)="$event.preventDefault()" (click)="press($event) && gathered.emit(terminal.address)">{{ gather.words }} <kbd>{{ 'Alt+Shift+X' | keys }}</kbd></button></li>
          }
        }
      }
    </ol>
    <button type="button" class="new" (click)="isFirst($event) && startNew.emit()">New terminal <kbd>{{ 'Alt+N' | keys }}</kbd></button>
  `,
  styles: `
    :host { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--side); }
    h2 { margin: 0; padding: 14px 16px 8px; color: var(--dim); font: 600 13px/1.3 var(--text); }
    ol { flex: 0 1 auto; margin: 0; padding: 0; overflow-y: auto; list-style: none; scrollbar-width: thin; scrollbar-color: var(--pick) transparent; }
    li { position: relative; }
    .lifted { opacity: 0.45; }
    .gap::before, .gap-after::after { content: ""; position: absolute; z-index: 1; left: 0; right: 0; height: 3px; background: var(--ink); pointer-events: none; }
    .gap::before { top: -1px; }
    .gap-after::after { bottom: 0; }
    .row {
      display: grid; grid-template: "place name agent agent" auto "mark state state time" auto / 20px 1fr auto auto; gap: 3px 6px; align-items: baseline;
      width: 100%; padding: 9px 14px 10px 12px; border: 0; border-radius: 0; background: none; color: var(--ink); text-align: left;
    }
    li { display: flow-root; border-left: 4px solid transparent; }
    .row:hover { background: var(--field); }
    .row[aria-current=true] { background: none; }
    li:has(> .row[aria-current=true]) { border-left-color: var(--ink); background: var(--pick); }
    /* It stands below the words it is about, and is as wide as its own. In a narrow list its key has no room beside them, and falls out of sight. */
    .offer { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 4px; min-height: 26px; height: 26px; margin: -3px 12px 10px 38px; padding: 0 9px; overflow: hidden; background: var(--veil); font-size: 12.5px; line-height: 24px; }
    .offer:hover { background: var(--veil-hot); }
    .under .offer { margin: 0 12px 8px 68px; }
    .gather .offer { margin: 2px 12px 10px 38px; background: none; color: var(--dim); }
    .gather .offer:hover { background: var(--field); color: var(--ink); }
    .row::before { content: ""; grid-area: mark; align-self: center; width: 10px; height: 10px; box-sizing: border-box; border: 2px solid var(--idle); border-radius: 50%; }
    .place { grid-area: place; color: var(--dim); font-size: 12px; }
    .name { grid-area: name; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .agent { grid-area: agent; color: var(--dim); font-size: 12px; }
    .mark { align-self: center; justify-self: end; min-width: 24px; padding: 0 4px; border-radius: 4px; font: 700 10.5px/17px var(--text); letter-spacing: 0.02em; text-align: center; }
    /* One line. Whatever has no room there falls into a second one, which nobody sees: the model first, then the stage, and the note when there is hardly any. */
    .says, .now, .at { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; height: 19px; overflow: hidden; }
    .says { grid-area: state; }
    .now { max-width: 100%; }
    .state { max-width: 100%; overflow: hidden; color: var(--idle); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
    .at { flex: 1 1 0; column-gap: 0; max-width: max-content; }
    .at::before { width: 0; content: ""; }
    .at em { flex: 1 1 32px; max-width: max-content; overflow: hidden; color: var(--dim); font-size: 12.5px; font-style: normal; text-overflow: ellipsis; white-space: nowrap; }
    .note { flex: 1000 1 48px; max-width: max-content; padding: 1px 6px; overflow: hidden; border-radius: 4px; background: var(--veil); font: 400 12px/1.3 var(--text); text-overflow: ellipsis; white-space: nowrap; }
    .works { color: var(--dim); font-size: 12.5px; white-space: nowrap; }
    /* A row of its own only when there are any. */
    .words { grid-area: 3 / 2 / auto / -1; display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; color: var(--dim); font: 400 12.5px/1.35 var(--text); overflow-wrap: anywhere; }
    /* What is on its way to its agent. Nobody has to do anything, so it is as quiet as the words. */
    .hears { grid-column: 2 / -1; color: var(--dim); font: italic 400 12.5px/1.35 var(--text); overflow-wrap: anywhere; }
    .time { grid-area: time; color: var(--dim); font-size: 12px; font-variant-numeric: tabular-nums; }
    /* Whoever belongs to the one above has a row to themselves, and a second one only for the words of the agent. The dots of all of them stand in one line. */
    .under .row { grid-template: "mark agent name state time" auto / 20px auto minmax(0, 1fr) auto auto; gap: 1px 6px; padding: 4px 12px 5px 12px; }
    li:has(+ .under):not(.under) .row { padding-bottom: 5px; }
    .under:not(:has(+ .under)) .row { padding-bottom: 9px; }
    .under .name { font-size: 13.5px; font-weight: 500; }
    .under :is(.says, .now) { flex-wrap: nowrap; height: auto; }
    .under .says { max-width: 150px; }
    .under .words { grid-area: 2 / 3 / auto / -1; }
    .under .hears { grid-column: 3 / -1; }
    [data-state=working] .state, [data-state=starting] .state, [data-state=background] .state { color: var(--work); }
    [data-state=working]::before { border-color: var(--work) !important; background: linear-gradient(90deg, var(--work) 50%, transparent 50%); }
    [data-state=background]::before { border-color: var(--work) !important; }
    [data-state=starting]::before { border-color: var(--work) !important; border-style: dotted !important; }
    [data-state=unclear]::before { border-style: dotted !important; }
    [data-state=stopped]::before { height: 2px !important; border-width: 1px !important; border-radius: 0 !important; }
    .finished::before { content: "\u2713" !important; width: auto !important; height: auto !important; border: 0 !important; color: var(--idle); font: 700 12px/10px var(--text); }
    .marked .state { color: var(--ink); font-weight: 600; }
    .marked::before { border: 2px solid var(--ink) !important; background: var(--ink) !important; }
    /* As many as are counted above the list. */
    .calls .state { color: var(--calls); font-weight: 600; }
    .calls::before { border-color: var(--calls) !important; background: var(--calls) !important; }
    .new { display: flex; justify-content: space-between; align-items: center; margin: 12px 14px 14px; }
  `,
  host: { '(dragover)': 'over($event)', '(drop)': 'put($event)', '(pointermove)': 'move()', '(pointerleave)': 'leave()' },
})
export class TerminalList {
  public readonly choose = output<Address>();
  public readonly startNew = output();
  /** The keyboard was here, for a drag or a press, and goes back to the terminal. */
  public readonly givesBack = output();
  /** Nobody has to come for the mark of this one. */
  public readonly left = output<Address>();
  /** Those in the group of this one whose work is done shall go. */
  public readonly gathered = output<Address>();

  protected readonly desk = inject(Desk);
  protected readonly sizes = inject(Sizes);
  protected readonly limits = LIST_WIDTH;
  protected readonly isFirst = isFirst;
  protected readonly keyOf = keyOf;
  protected readonly reasonShown = reasonShown;
  protected readonly needsThePerson = needsThePerson;
  protected readonly inWords = inWords;
  protected readonly inOneRow = inOneRow;
  protected readonly startedWith = startedWith;
  protected readonly keysOf = keysOf;
  protected readonly FINISHED = FINISHED;
  /** The rows. A new one that an agent has opened comes into the middle of them, so it waits like the words below, as long as it is the list of the same workflow. */
  protected readonly listed = linkedSignal<{ readonly all: readonly TerminalView[]; readonly of: string | null | undefined; readonly waits: boolean }, readonly TerminalView[]>({
    source: () => ({ all: this.desk.shown(), of: this.desk.workflow(), waits: this._isMoving() }),
    computation: ({ all, of, waits }, before) => (waits && before !== undefined && before.source.of === of ? all.filter((one) => one.openedBy === null || before.value.some(({ address }) => sameAddress(address, one.address))) : all),
  });
  /** The words below the names. They push the rows aside, so they wait while the mouse is on its way to one of them. */
  protected readonly below = linkedSignal<{ readonly words: ReadonlyMap<string, string>; readonly waits: boolean }, ReadonlyMap<string, string>>({
    source: () => ({ words: this.desk.words(), waits: this._isMoving() }),
    computation: ({ words, waits }, before) => (waits && before !== undefined ? before.value : words),
  });
  /** What the person has sent to their agent and that could not hear yet, and what other agents have to say to it. */
  protected readonly news = linkedSignal<{ readonly now: News; readonly waits: boolean }, News>({
    source: () => ({ now: this._news(), waits: this._isMoving() }),
    computation: ({ now, waits }, before) => (waits && before !== undefined ? before.value : now),
  });
  /** These push the rows aside too. */
  protected readonly offers = linkedSignal<{ readonly now: Offers; readonly waits: boolean }, Offers>({
    source: () => ({ now: this._offers(), waits: this._isMoving() }),
    computation: ({ now, waits }, before) => (waits && before !== undefined ? before.value : now),
  });
  /** At which stage of its workflow each of them stands, by its number. */
  protected readonly stages = computed(() => new Map(this._board.cards().flatMap((card) => { const stage = this._board.stageOf(card); return stage === null ? [] : [[card.number, stage.name] as const]; })));
  /** Above which row the dragged terminal would go, counted from the top; null when it would stay where it is, or cannot go there. */
  protected readonly gap = computed(() => this._place());

  private readonly _board = inject(Board);
  private readonly _rows = viewChildren<ElementRef<HTMLElement>>('row');
  private readonly _lifted = signal<Address | null>(null);
  private readonly _place = signal<number | null>(null);
  /** Everybody who is dragged now. */
  private readonly _block = computed<readonly TerminalView[]>(() => {
    const [lifted, listed] = [this._lifted(), this.listed()];
    const one = lifted === null ? undefined : listed.find(({ address }) => sameAddress(address, lifted));
    if (one === undefined) return [];
    return isUnder(listed, one) ? [one] : groupOf(listed, one);
  });
  private readonly _news = computed<News>(() => new Map(this.desk.terminals().map((one) => {
    const [{ passed }, { toSend }] = [this.desk.clock(), one];
    const [others, heard] = [toHear(one, passed), hasHeard(one)];
    return [keyOf(one.address), [...(heard === null ? [] : [heard]), ...(toSend === undefined ? [] : [{ words: waitingInTheList(toSend), title: WHERE_IT_WAITS }]), ...(others === null ? [] : [{ words: others, title: whenItHears(one, passed) }])]];
  })));
  private readonly _offers = computed<Offers>(() => {
    const [chosen, last, finished] = [this.desk.chosen(), this.desk.group().at(-1), this.desk.finished()];
    const unseen = finished.filter((one) => reasonShown(one)?.kind === 'unseen').length;
    const canLeave = chosen !== null && this.desk.canDismiss();
    return {
      leave: canLeave ? { key: keyOf(chosen.address), words: chosen.reason?.kind === 'asks' ? 'No answer needed' : 'Leave it so' } : null,
      gather: last !== undefined && finished.length > 1 ? { key: keyOf(last.address), words: `Close ${finished.length} finished${unseen === 0 ? '' : `, ${unseen} not seen`}` } : null,
    };
  });
  /** When the mouse has moved the last time; null when it is somewhere else. */
  private readonly _movedAt = signal<number | null>(null);
  private readonly _isMoving = computed(() => { const at = this._movedAt(); return at !== null && this.desk.clock().now - at < RESTS_AFTER_MS; });

  protected move(): void {
    this._movedAt.set(Date.now());
  }

  protected leave(): void {
    this._movedAt.set(null);
  }

  /** The mark goes at once, and what stood below it goes too, also under the mouse. */
  protected leaveIt(event: MouseEvent, terminal: Address): void {
    if (!this.press(event)) return;
    this.below.update((before) => new Map([...before].filter(([key]) => key !== keyOf(terminal))));
    this.left.emit(terminal);
  }

  /** The button has done its work. Whoever has pressed a key for it goes on in the terminal. */
  protected press(event: MouseEvent): boolean {
    if (!isFirst(event)) return false;
    this.offers.set({ leave: null, gather: null });
    if (event.detail === 0) this.givesBack.emit();
    return true;
  }

  /** The first of a group is lifted with all of it. */
  protected isLifted(terminal: TerminalView): boolean {
    return this._block().includes(terminal);
  }

  protected lift({ dataTransfer }: DragEvent, { address }: TerminalView): void {
    dataTransfer?.setData(A_TERMINAL, keyOf(address));
    this._lifted.set(address);
  }

  protected over(event: DragEvent): void {
    if (this._lifted() === null || event.dataTransfer === null) return;
    event.preventDefault();
    this.move();
    const rows = this._rows().map(({ nativeElement }) => nativeElement.getBoundingClientRect());
    const place = rows.findIndex(({ top, height }) => event.clientY < top + height / 2);
    const after = this._after(this.listed()[place]?.address ?? null);
    event.dataTransfer.dropEffect = after === null ? 'none' : 'move';
    this._place.set(after === null ? null : this._gapIn(after));
  }

  protected put(event: DragEvent): void {
    event.preventDefault();
    const [[one], place] = [this._block(), this.gap()];
    this.letGo();
    if (one !== undefined && place !== null) void this.desk.ask({ kind: 'move', terminal: one.address, before: beforeAt(this.desk.terminals(), one, place, this.listed()) });
  }

  protected letGo(): void {
    this.leave();
    this._lifted.set(null);
    this._place.set(null);
    this.givesBack.emit();
  }

  /** The list as it would be, or null when they cannot stand there. */
  private _after(before: Address | null): readonly TerminalView[] | null {
    const [first] = this._block();
    return first === undefined ? null : movedTo(this.listed(), first, before);
  }

  /** Above whom they would come to stand. */
  private _gapIn(after: readonly TerminalView[]): number | null {
    const listed = this.listed();
    if (after.every((one, place) => one === listed[place])) return null;
    const next = after[after.findLastIndex((one) => this.isLifted(one)) + 1];
    return next === undefined ? listed.length : listed.indexOf(next);
  }
}
