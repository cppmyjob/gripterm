import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, computed, inject, input, signal } from '@angular/core';
import { type WorkflowChange, isSameName, reordered } from '@gripterm/core';
import type { LaneView, WorkflowView } from '@gripterm/protocol';
import { isFirst } from '../terminals/presses';
import { Board } from './board';
import { CarryRow } from './carry-row';
import { Field, type Written } from './field';
import { Flows, calledAs } from './flows';
import { nth } from './trails';
import { backsOf, editedTracks, leastEdited } from './widths';

/** As the core has them. */
const MOST = { name: 48, line: 500 };
/** Those who often take part, in this order. */
const PEOPLE = ['PM', 'Lead', 'QA', 'DevOps', 'Designer'];
const NEW_STAGE = 'New stage';
/** From which time on somebody can be marked who comes to a stage again. */
const OFTEN = { least: 2, most: 6 };
const TIMES = Array.from({ length: OFTEN.most - OFTEN.least + 1 }, (_, more) => OFTEN.least + more);

/** These have a use of their own, and nobody carries the row by them. */
const HAS_A_USE = 'button, input, label, select, g-field';

const NAMES = new Intl.ListFormat('en');

type StageView = WorkflowView['stages'][number];
/** The first of these that is not there yet, or the last one with a number behind it. */
function freeName(names: readonly string[], all: readonly string[]): string {
  const isFree = (name: string): boolean => !all.some((one) => isSameName(one, name));
  const known = names.find(isFree);
  if (known !== undefined) return known;
  for (let more = 2; ; more += 1) { const name = `${names.at(-1)} ${more}`; if (isFree(name)) return name; }
}

/** A workflow while it is changed, row by row, where it stands on the board. Whatever is written counts at once, and each of it is one step to take back. */
@Component({
  selector: 'g-edited-lane',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Field],
  template: `
    <header>
      <g-field class="called" label="Name of the workflow" [value]="flow().name" [most]="most.name" [takesKeys]="true" (written)="edit({ what: 'name', name: $event.words }, $event)" />
      <p>Every change counts at once</p>
      <label class="tick"><input #move type="checkbox" [checked]="flow().agentsMove" (change)="turn(move, flow().agentsMove, { what: 'agents-move', isOn: move.checked })">Agents may move their terminals</label>
      @if (unaware(); as words) { <p>{{ words }}</p> }
      <button type="button" class="main" (click)="isFirst($event) && done()">Done</button>
    </header>
    <div class="table" [class.stacked]="isStacked()" [style.--cols]="tracks()" [style.--stages]="flow().stages.length">
      <div class="heads">
        <span></span><span class="who own">Words for the agent</span>
        @for (who of flow().people; track $index) {
          <div class="who"><g-field label="Who takes part" [value]="who" [most]="most.name" [takesKeys]="fresh() === 'with ' + who" (written)="edit({ what: 'rename-person', who, name: $event.words }, $event)" /><button type="button" class="quiet" title="Takes no part any more" [attr.aria-label]="who + ' takes no part any more'" (click)="isFirst($event) && does({ what: 'drop-person', who }, who + ' takes no part in ' + flow().name + ' any more')">×</button></div>
        }
        <button type="button" class="join" title="Somebody else takes part: a tester, DevOps…" (click)="isFirst($event) && join()">+ Person</button>
      </div>
      @for (stage of flow().stages; track stage.id; let place = $index) {
        <div class="step" [attr.data-row]="stage.id" [class.lifted]="rows.ghost()?.kind === 'stage' && rows.ghost()?.id === stage.id" [style.grid-row]="place + 2" (pointerdown)="lift($event, stage)">
          <div class="stage" [class.optional]="stage.optional" [class.asks-first]="stage.askMe" [class.last]="$last">
            <div class="box">
              <span class="num">{{ place + 1 }}</span>
              <g-field [label]="'Name of stage ' + (place + 1)" [value]="stage.name" [most]="most.name" [takesKeys]="fresh() === 'stage ' + stage.name" (written)="edit({ what: 'stage', stage: stage.id, now: { name: $event.words } }, $event)" />
              <button type="button" class="shift" title="Up" [attr.aria-label]="'Move ' + stage.name + ' up'" [disabled]="$first" (click)="shift(stage.id, -1)">↑</button>
              <button type="button" class="shift" title="Down" [attr.aria-label]="'Move ' + stage.name + ' down'" [disabled]="$last" (click)="shift(stage.id, 1)">↓</button>
            </div>
            @if (!$last) { <button type="button" class="between" title="Add a stage between them" [attr.aria-label]="'Add a stage after ' + stage.name" (click)="isFirst($event) && add(flow().stages[place + 1]?.id ?? null)">+</button> }
          </div>
          <div class="cards words">
            @if (asking() === stage.id) {
              <div class="rest" role="group" [attr.aria-label]="'Delete ' + stage.name + '?'">
                <label>{{ standing(stage.id) }} {{ standing(stage.id) === 1 ? 'stands' : 'stand' }} at “{{ stage.name }}”. Where to?<select #to>@for (other of flow().stages; track other.id) { @if (other.id !== stage.id) { <option [value]="other.id" [selected]="other.id === flow().stages[$index === 0 ? 1 : place - 1]?.id">{{ other.name }}</option> } }</select></label>
                <button type="button" class="main" (click)="isFirst($event) && drop(stage, to.value)">Delete the stage</button><button type="button" class="quiet" (click)="asking.set(null)">Keep it</button>
              </div>
            } @else {
              <g-field class="saying" hint="nothing" [label]="'Words for the agent at ' + stage.name" [value]="stage.say" [most]="most.line" (written)="edit({ what: 'stage', stage: stage.id, now: { say: $event.words } }, $event)" />
              <button type="button" class="quiet" [attr.aria-expanded]="opened() === stage.id" [attr.aria-label]="(opened() === stage.id ? 'Less about ' : 'More about ') + stage.name" (click)="opened.set(opened() === stage.id ? null : stage.id)">{{ opened() === stage.id ? 'Less' : 'More' }}</button>
              @if (opened() === stage.id) {
                <div class="rest">
                  <p class="aside">{{ '{name}' }} in the words becomes the name of the card</p>
                  <label class="tick"><input #optional type="checkbox" [checked]="stage.optional" (change)="turn(optional, stage.optional, { what: 'stage', stage: stage.id, now: { optional: optional.checked } })">may be skipped</label>
                  @if (!$last) { <label class="tick"><input #asks type="checkbox" [checked]="stage.askMe" (change)="turn(asks, stage.askMe, { what: 'stage', stage: stage.id, now: { askMe: asks.checked } })">ask me before the next</label> }
                  @if (!$first) { <label>After it, back to<select #back (change)="turn(back, stage.backTo ?? '', { what: 'stage', stage: stage.id, now: { backTo: back.value === '' ? null : back.value } })"><option value="">nowhere</option>@for (other of flow().stages.slice(0, place); track other.id) { <option [value]="other.id" [selected]="stage.backTo === other.id">{{ other.name }}</option> }</select></label> }
                  <label>Mark who comes again<select #often (change)="turn(often, '' + (stage.tooOften ?? ''), { what: 'stage', stage: stage.id, now: { tooOften: often.value === '' ? null : +often.value } })"><option value="">never</option>@for (times of timesFor(stage); track times) { <option [value]="times" [selected]="stage.tooOften === times">from the {{ nth(times) }} time</option> }</select></label>
                  @if (flow().stages.length > 1) { <button type="button" class="quiet" (click)="isFirst($event) && askToDrop(stage)">Delete this stage</button> }
                </div>
              } @else if (told(stage) !== '') { <p class="told">{{ told(stage) }}</p> }
            }
          </div>
          @for (who of flow().people; track $index) {
            <div class="cards with" [attr.data-name]="who"><input #part type="checkbox" [checked]="stage.with[who] !== undefined" [attr.aria-label]="who + ' takes part at ' + stage.name" [title]="who + ' takes part here'" (change)="turn(part, stage.with[who] !== undefined, { what: 'does', stage: stage.id, who, does: part.checked ? '' : null })"><g-field hint="what they do" [label]="'What ' + who + ' does at ' + stage.name" [value]="stage.with[who] ?? ''" [most]="most.line" (written)="edit({ what: 'does', stage: stage.id, who, does: $event.words }, $event)" /></div>
          }
        </div>
      }
      @for (back of backsOf(flow().stages); track back.from) { <i class="back" [style.grid-row]="back.to + ' / ' + back.from" [style.margin-left.px]="back.aside"></i> }
    </div>
    <button type="button" class="plus" (click)="isFirst($event) && add(null)">+ Add a stage</button>
  `,
  styleUrls: ['./lane.css', './edited-lane.css'],
})
export class EditedLane {
  public readonly lane = input.required<LaneView>();

  protected readonly rows = inject(CarryRow);
  protected readonly isFirst = isFirst;
  protected readonly nth = nth;
  protected readonly backsOf = backsOf;
  protected readonly most = MOST;
  protected readonly flow = computed((): WorkflowView => this.lane().workflow ?? { name: this.lane().id, agentsMove: true, people: [], widths: {}, stages: [] });
  /** The stage whose rare settings are open. */
  protected readonly opened = signal<string | null>(null);
  /** Somebody stands at this one, and the person is asked where they go. */
  protected readonly asking = signal<string | null>(null);
  /** What has only just been added and waits for its name: "stage" or "with", and how it is called so far. */
  protected readonly fresh = signal<string | null>(null);
  protected readonly tracks = computed(() => editedTracks(this.flow().people.length));
  protected readonly isStacked = computed(() => this._width() > 0 && this._width() < leastEdited(this.flow().people.length));

  /** Those who stand here and whose agents cannot do that yet. */
  protected readonly unaware = computed(() => {
    const all = this._board.cards().flatMap(({ at, terminal }) => (at?.workflow === this.lane().id && terminal?.knowsBoard === false ? [terminal.name] : []));
    return all.length === 0 ? null : `${NAMES.format(all)} ${all.length === 1 ? 'hears of it when it is' : 'hear of it when they are'} started again`;
  });

  private readonly _board = inject(Board);
  private readonly _flows = inject(Flows);
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _width = signal(0);
  /** This stage has gone up or down, and its arrow has the keyboard again when it stands there. */
  private readonly _shifted = signal<{ readonly stage: string; readonly by: -1 | 1 } | null>(null);
  /** What was written into a field the last, as long as nobody has said whether it can be so. */
  private _asked: Promise<string | null> | null = null;

  constructor() {
    const room = new ResizeObserver(() => { this._width.set(this._host.clientWidth); });
    afterNextRender(() => { this._width.set(this._host.clientWidth); room.observe(this._host); });
    inject(DestroyRef).onDestroy(() => { room.disconnect(); });
    afterRenderEffect(() => {
      const shifted = this._shifted();
      if (shifted === null) return;
      const row = [...this._host.querySelectorAll<HTMLElement>('.step')].find((one) => one.dataset.row === shifted.stage);
      const arrows = [...row?.querySelectorAll<HTMLButtonElement>('.shift') ?? []];
      (shifted.by === 1 ? arrows.toReversed() : arrows).find(({ disabled }) => !disabled)?.focus();
      this._shifted.set(null);
    });
  }

  /** From a field, which says itself why it cannot be so. */
  protected async edit(change: WorkflowChange, { says }: Written): Promise<void> {
    const asked = this._flows.tries(this.lane(), change);
    this._asked = asked;
    says(await asked);
    if (this._asked === asked) this._asked = null;
  }

  protected async does(change: WorkflowChange, words: string | null = null): Promise<boolean> {
    return await this._flows.change(this.lane(), change, words);
  }

  /** A tick or a choice. When it cannot be so it shows again what is there. */
  protected async turn(one: HTMLInputElement | HTMLSelectElement, was: boolean | string, change: WorkflowChange): Promise<void> {
    if (await this.does(change)) return;
    if (typeof was === 'string') one.value = was;
    else (one as HTMLInputElement).checked = was;
  }

  protected async done(): Promise<void> {
    // Whoever goes from a field right to this button sees first why that was not taken.
    if (await this._asked === null) this._board.changing.set(null);
  }

  protected async add(before: string | null): Promise<void> {
    const name = freeName([NEW_STAGE], this.flow().stages.map((stage) => stage.name));
    if (await this.does({ what: 'add-stage', name, before })) this.fresh.set(`stage ${name}`);
  }

  protected async join(): Promise<void> {
    const who = freeName([...PEOPLE, 'Person'], this.flow().people);
    if (await this.does({ what: 'add-person', who })) this.fresh.set(`with ${who}`);
  }

  /** The button goes along with its row, and the keyboard with it. */
  protected async shift(stage: string, by: -1 | 1): Promise<void> {
    const ids = this.flow().stages.map(({ id }) => id);
    await this._move(stage, ids[ids.indexOf(stage) + (by === 1 ? 2 : -1)] ?? null);
    this._shifted.set({ stage, by });
  }

  /** By its number or by an empty place of its row. In the fields somebody writes and marks a text. */
  protected lift(event: PointerEvent, { id, name }: StageView): void {
    const board = this._host.closest<HTMLElement>('.rolls');
    if (board === null || this.flow().stages.length < 2 || (event.target instanceof Element && event.target.closest(HAS_A_USE) !== null)) return;
    this.rows.begin(event, { kind: 'stage', id, name, all: () => [...this._host.querySelectorAll<HTMLElement>('.step')], idOf: ({ dataset }) => dataset.row ?? '', goes: (before) => { void this._move(id, before); } }, board);
  }

  protected askToDrop(stage: StageView): void {
    if (this.standing(stage.id) === 0) void this.drop(stage, null);
    else this.asking.set(stage.id);
  }

  protected async drop({ id, name }: StageView, to: string | null): Promise<void> {
    if (await this.does({ what: 'drop-stage', stage: id, to }, `\u201C${name}\u201D is gone from ${calledAs(this.lane())}`)) this.asking.set(null);
  }

  protected standing(stage: string): number {
    return this._board.standingAt(this.lane().id, stage);
  }

  /** What is seldom set, in a few words. */
  protected told({ optional, askMe, backTo, tooOften }: StageView): string {
    const back = this.flow().stages.find(({ id }) => id === backTo)?.name;
    return [optional ? 'may be skipped' : '', askMe ? 'asks me first' : '', back === undefined ? '' : `back to ${back}`, tooOften === null ? '' : `marked from the ${nth(tooOften)} time`].filter((words) => words !== '').join(', ');
  }

  /** Also one that only the file can have. */
  protected timesFor({ tooOften }: StageView): readonly number[] {
    return tooOften === null || TIMES.includes(tooOften) ? TIMES : [...TIMES, tooOften];
  }

  /** Before that one, or behind all others. Whoever went back to a stage that comes after it now goes back nowhere, and that is said. */
  private async _move(stage: string, before: string | null): Promise<void> {
    const { stages } = this.flow();
    const nameOf = (id: string | null): string => `\u201C${stages.find((one) => one.id === id)?.name}\u201D`;
    const lost = reordered(stages, stage, before).flatMap(({ id, backTo }) => { const was = stages.find((one) => one.id === id)?.backTo ?? null; return was === backTo ? [] : [`${nameOf(id)} does not go back to ${nameOf(was)} any more: that comes after it now`]; });
    await this.does({ what: 'move-stage', stage, before }, lost.length === 0 ? null : lost.join('. '));
  }
}
