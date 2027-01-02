import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { type Address, needsThePerson } from '@gripterm/core';
import type { LaneView, WorkflowView } from '@gripterm/protocol';
import { Doing } from '../look/doing';
import { Exports } from '../look/exports';
import { Sizes } from '../settings/sizes';
import { Draft } from '../terminals/draft';
import { isFirst } from '../terminals/presses';
import { Board } from './board';
import { CardView } from './card';
import { type Card, type Part, allOf, isAt, isOnlyClosed, nameOf } from './cards';
import { OTHER, OTHER_NAME, columnFor, holderOf, inCounts, othersIn } from './columns';
import { Carry } from './carry';
import { CarryRow } from './carry-row';
import { DoneOnes } from './done-ones';
import { oldOnes } from './closed-ones';
import { EditedLane } from './edited-lane';
import { Flows, calledAs } from './flows';
import { Menu } from './menu';
import { Moves } from './moves';
import { PartLine } from './part';
import { Trails } from './trails';
import { backsOf, columnsOf, leastWidth, pulled, tracksOf, usualAt } from './widths';

/** With every press of an arrow an edge goes so far. */
const NUDGE = 16;
/** What moves less than this was no pull. */
const HOLDS = 3;

/** An edge in the hand of the person: which one, where it was taken, and how wide all columns were then. */
interface Pull {
  readonly place: number;
  /** Null when the keys pull. */
  readonly from: number | null;
  readonly was: readonly number[];
  readonly by: number;
  /** It stands as it was pulled until the program has answered, and nobody pulls at it any more. */
  readonly isLetGo: boolean;
}

const many = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`;

/** One workflow. Its stages go down, and across them stands whose turn it is: that of the person first, then a column for everybody who takes part. */
@Component({
  selector: 'g-lane',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardView, EditedLane, PartLine],
  template: `
    @if (isChanged()) { <g-edited-lane [lane]="lane()" /> } @else {
    <header [class.goes]="canGo()" (pointerdown)="lift($event)">
      <button type="button" class="fold" [attr.aria-expanded]="!isFolded()" [attr.aria-label]="(isFolded() ? 'Unfold ' : 'Fold ') + name()" (click)="board.fold(lane().id)"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" /></svg></button>
      <h3>{{ name() }}</h3>
      <p>{{ counts() }}@if (lane().done !== undefined) { <button type="button" class="quiet" aria-haspopup="dialog" title="What is done here" #list (click)="isFirst($event) && done.ask(lane().id, list)">{{ lane().done === 0 ? 'done earlier' : lane().done + ' done' }}</button> }</p>
      @if (isFolded() && callers()[0]; as first) { <button type="button" class="waiting" (click)="isFirst($event) && enters.emit(first)">{{ callers().length }} {{ callers().length === 1 ? 'waits' : 'wait' }} for you</button> }
      @if (canChange()) { <button type="button" class="quiet" [attr.aria-label]="'Edit ' + name()" title="Change its stages, the words for the agents and who takes part" (click)="isFirst($event) && flows.begin(lane())">Edit</button> }
      <button type="button" class="quiet dots" aria-haspopup="menu" [attr.aria-label]="'More for ' + name()" (click)="isFirst($event) && ask($event)">⋯</button>
    </header>
    @if (lane().wrong; as wrong) { <p class="wrong" role="alert"><strong>{{ lane().id }}.json cannot be read{{ wrong.line === null ? '' : ', line ' + wrong.line }}.</strong> {{ wrong.why }}{{ lane().workflow === null ? '' : ' The board shows it as it was before.' }}</p> }
    @if (isFolded()) {
      <p class="folded">{{ inShort() }}{{ awaited() === '' ? '' : '. You wait for ' + awaited() }}</p>
    } @else if (lane().workflow; as flow) {
      <div class="table" [class.stacked]="isStacked()" [class.pulled]="pull() !== null" [style.--cols]="tracks()" [style.--stages]="flow.stages.length" [class.alone]="others().length === 0">
        <div class="rails">
          @for (column of columns(); track $index; let place = $index) {
            <i class="rail" [class.own]="column.kind === 'own'">
              @if (place > 0) { <b class="edge" role="separator" aria-orientation="vertical" tabindex="0" [attr.aria-label]="'Edge before ' + (column.kind === 'own' ? 'You' : column.name)" [attr.aria-valuenow]="place" title="Drag it: one column wider, the other narrower. Press it twice for the usual width" (pointerdown)="take($event, place)" (pointermove)="pullOn($event)" (pointerup)="letGo()" (pointercancel)="pull.set(null)" (keydown)="nudge($event, place)" (keyup)="letGo()" (blur)="letGo()" (dblclick)="moves.pull(lane(), usualAt(columns(), place))"></b> }
            </i>
          }
        </div>
        @if (others().length > 0) {
          <div class="heads"><span></span>@for (head of heads(); track head.name) { <span class="who" [class.own]="$first" [class.busy]="head.isBusy" [title]="head.about">{{ head.name }}</span> }</div>
        }
        @for (stage of flow.stages; track stage.id; let place = $index) {
          <div class="step" [attr.data-stage]="stage.id" [style.grid-row]="place + 2">
            @let way = trails.shownAt(lane().id, stage.id);
            <div class="stage" [class.optional]="stage.optional" [class.asks-first]="stage.askMe" [class.last]="$last" [class.been]="way !== null" [class.now]="way?.isNow" [class.hot]="hot()?.stage === stage.id">
              <div class="box" [title]="toldOf(stage)"><span class="num">{{ place + 1 }}</span><b>{{ stage.name }}</b>@if (way !== null) { <span class="spent">{{ way.words }}</span> }<button type="button" class="add" [title]="'New terminal at \u201C' + stage.name + '\u201D'" [attr.aria-label]="'New terminal at ' + stage.name" (click)="isFirst($event) && begin(stage)">+</button><span class="say">{{ stage.say }}</span></div>
            </div>
            <ul class="cards own" data-cell="" [class.hot]="isHot(stage.id, null)" [attr.aria-label]="stage.name">
              @for (card of cardsAt(stage.id, null); track card.number) { <li><g-card [card]="card" (enters)="enters.emit($event)" /></li> }
              @if (oldAt(stage.id).size; as count) { <li class="old"><button type="button" class="quiet" [attr.aria-expanded]="board.isUnfolded(lane().id, stage.id)" (click)="isFirst($event) && board.unfold(lane().id, stage.id)">{{ board.isUnfolded(lane().id, stage.id) ? 'Only the last closed ones' : count + ' more closed' }}</button></li> }
              @for (one of apartAt(stage.id); track one.terminal.address.number) { <li><g-part [terminal]="one.terminal" [main]="one.card.number" [of]="nameOf(one.card)" (enters)="enters.emit($event)" /></li> }
            </ul>
            @for (who of others(); track who) {
              <ul class="cards with" [attr.data-cell]="who" [attr.data-name]="called(who)" [class.hot]="isHot(stage.id, who)" [attr.aria-label]="stage.name + (who === OTHER ? ', waits for something else' : ', with ' + who)">
                @let waited = trails.shownWith(lane().id, stage.id, who);
                @if (stage.with[who] !== undefined || waited !== null) { <li class="does" [class.part]="stage.with[who] === ''" [class.was]="waited !== null" [title]="stage.with[who] === '' ? who + ' takes part here' : ''"><span>{{ stage.with[who] }}</span>@if (waited !== null) { <b>{{ waited }}</b> }</li> }
                @for (card of cardsAt(stage.id, who); track card.number) { <li><g-card [card]="card" (enters)="enters.emit($event)" /></li> }
                @for (card of alsoAt(stage.id, who); track card.number) { <li><button type="button" class="stub" [title]="'It waits for ' + (who === OTHER ? 'something else' : who) + ' too. Its card stands with ' + card.awaits[0]?.who" (click)="isFirst($event) && board.show(card)">{{ nameOf(card) }}</button></li> }
              </ul>
            }
          </div>
        }
        @for (back of backsOf(flow.stages); track back.from) { <i class="back" [style.grid-row]="back.to + ' / ' + back.from" [style.margin-left.px]="back.aside"></i> }
      </div>
    }
    }
  `,
  styleUrl: './lane.css',
  host: { role: 'region', '[attr.aria-label]': 'name()', '[attr.data-lane]': 'lane().id', '[class.small]': 'rows.ghost()?.kind === "lane"', '[class.lifted]': 'rows.ghost()?.kind === "lane" && rows.ghost()?.id === lane().id' },
})
export class Lane {
  public readonly lane = input.required<LaneView>();
  public readonly enters = output<Address>();

  protected readonly board = inject(Board);
  protected readonly moves = inject(Moves);
  protected readonly flows = inject(Flows);
  protected readonly trails = inject(Trails);
  /** As long as one of the workflows is carried all of them are only as high as their names. */
  protected readonly rows = inject(CarryRow);
  protected readonly done = inject(DoneOnes);
  protected readonly isFirst = isFirst;
  protected readonly usualAt = usualAt;
  protected readonly backsOf = backsOf;
  protected readonly nameOf = nameOf;
  protected readonly OTHER = OTHER;
  /** While somebody pulls at an edge. */
  protected readonly pull = signal<Pull | null>(null);
  protected readonly name = computed(() => calledAs(this.lane()));
  /** Nobody changes what nobody can read. */
  protected readonly canChange = computed(() => this.lane().workflow !== null && this.lane().wrong === null);
  protected readonly isChanged = computed(() => this.canChange() && this.board.changing() === this.lane().id);
  protected readonly isFolded = computed(() => this.board.folded().has(this.lane().id));
  /** There is another place for it. */
  protected readonly canGo = computed(() => this.board.lanes().length > 1);
  protected readonly cards = computed(() => this.board.cards().filter(({ at }) => at?.workflow === this.lane().id));
  /** Those who have a column beside that of the person. */
  protected readonly others = computed(() => { const { workflow } = this.lane(); return workflow === null ? [] : othersIn(workflow, this.cards()); });
  protected readonly columns = computed(() => (this.lane().workflow === null ? [] : columnsOf(this.others())));
  /** What stands above the columns. */
  protected readonly heads = computed(() => [
    { name: 'You', about: 'It is your turn, or that of your agent', isBusy: this.cards().some((card) => this.board.columnOf(card) === null) },
    ...this.others().map((who) => ({ name: this.called(who), about: who === OTHER ? 'It waits for something else: a release, another ticket' : `It waits for ${who}`, isBusy: this.cards().some((card) => this._isFor(card, who)) })),
  ]);
  /** "PM 2, QA": whom those here wait for. */
  protected readonly awaited = computed(() => inCounts(this.cards()));
  /** Where a card would go in this lane that is let go now. */
  protected readonly hot = computed(() => {
    const [target, ghost] = [this._carry.target(), this._carry.ghost()];
    if (target === null || ghost === null || target.at?.workflow !== this.lane().id) return null;
    // Over the stage itself it goes on waiting for the same ones.
    return { stage: target.at.stage, who: target.who === undefined ? holderOf(ghost.card, { people: this.lane().workflow?.people ?? [] }) : target.who };
  });
  protected readonly tracks = computed(() => tracksOf(this.columns(), { ...this.lane().workflow?.widths, ...this._pulled() }));
  protected readonly isStacked = computed(() => this._width() > 0 && this._width() < leastWidth(this.columns()));
  protected readonly counts = computed(() => {
    const [open, closed] = [this.cards().filter(({ terminal }) => terminal !== null).length, this.cards().filter(isOnlyClosed).length];
    return `${many(open, 'terminal')}${closed === 0 ? '' : `, ${closed} closed`}`;
  });
  /** Those here who need the person, also below others. */
  protected readonly callers = computed(() => this.cards().flatMap((card) => allOf(card)).filter((one) => needsThePerson(one)).map(({ address }) => address));
  /** Folded it still says where everybody is. */
  protected readonly inShort = computed(() => {
    const { workflow, id } = this.lane();
    const said = (workflow?.stages ?? []).map((stage) => ({ name: stage.name, count: this.cards().filter((card) => isAt(card, id, stage.id)).length })).filter(({ count }) => count > 0);
    return said.map(({ name, count }) => `${name} ${count}`).join(' \u00B7 ') || 'No terminals here';
  });

  private readonly _carry = inject(Carry);
  private readonly _doing = inject(Doing);
  private readonly _draft = inject(Draft);
  private readonly _menu = inject(Menu);
  private readonly _exports = inject(Exports);
  private readonly _sizes = inject(Sizes);
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _width = signal(0);
  private readonly _pulled = computed(() => { const pull = this.pull(); return pull === null ? {} : pulled(this.columns(), pull.place, pull.by, pull.was); });

  constructor() {
    const room = new ResizeObserver(() => { this._width.set(this._host.clientWidth); });
    afterNextRender(() => { this._width.set(this._host.clientWidth); room.observe(this._host); });
    inject(DestroyRef).onDestroy(() => { room.disconnect(); });
  }

  /** All but those that lie behind a line. */
  protected cardsAt(stage: string, who: string | null): readonly Card[] {
    const old = who === null && !this.board.isUnfolded(this.lane().id, stage) ? this.oldAt(stage) : null;
    return this._allAt(stage, who).filter((card) => old?.has(card) !== true);
  }

  protected oldAt(stage: string): ReadonlySet<Card> {
    return oldOnes(this._allAt(stage, null), this.board.outlined()?.number ?? null);
  }

  /** Those who work at this stage for a card that stands at another one. It is with the person to come for them, whoever has the turn with the card. */
  protected apartAt(stage: string): readonly (Part & { readonly card: Card })[] {
    return this.cards().flatMap((card) => card.apart.filter((one) => one.stage === stage).map((one) => ({ ...one, card })));
  }

  /** Those who wait for this one too, but stand with another one. */
  protected alsoAt(stage: string, who: string): readonly Card[] {
    return this.cards().filter((card) => isAt(card, this.lane().id, stage) && this.board.columnOf(card) !== who && this._isFor(card, who));
  }

  protected isHot(stage: string, who: string | null): boolean {
    const hot = this.hot();
    return hot?.stage === stage && hot.who === who;
  }

  protected called(who: string): string {
    return who === OTHER ? OTHER_NAME : who;
  }

  protected toldOf({ name, say, optional, askMe }: WorkflowView['stages'][number]): string {
    return `${name}${say === '' ? '' : `: ${say}`}${optional ? '. It may be skipped' : ''}${askMe ? '. No agent goes on from here without you' : ''}`;
  }

  /** By the line with its name, and not by what can be pressed there. */
  protected lift(event: PointerEvent): void {
    const board = this._host.closest<HTMLElement>('.rolls');
    if (board === null || !this.canGo() || (event.target instanceof Element && event.target.closest('button') !== null)) return;
    this.rows.begin(event, { kind: 'lane', id: this.lane().id, name: this.name(), all: () => [...board.querySelectorAll<HTMLElement>('g-lane')], idOf: ({ dataset }) => dataset.lane ?? '', goes: (before) => { this.board.put(this.lane().id, before); } }, board);
  }

  /** The usual form, and the stage with its words stand there already. */
  protected begin({ id, say }: WorkflowView['stages'][number]): void {
    this._draft.beginAt({ workflow: this.lane().id, stage: id, say });
    this._doing.begin('new');
  }

  protected ask({ currentTarget }: Event): void {
    const { id } = this.lane();
    const beside = currentTarget as Element;
    const [all, isKnown] = [this.board.lanes(), Object.keys(this.lane().workflow?.widths ?? {}).length > 0];
    const place = all.findIndex((one) => one.id === id);
    this._menu.ask(this.name(), [
      { words: 'Show its file', more: `${id}.json`, act: () => { this.flows.shown.set(id); } },
      { words: 'Export\u2026', more: 'for somebody else', act: () => { this._exports.ask({ what: { kind: 'workflow', id }, name: this.name(), beside, tells: (words) => { if (words !== null) this.moves.say(words); } }); } },
      null,
      { words: 'Move up', isOff: place === 0, act: () => { this.board.shift(id, -1); } },
      { words: 'Move down', isOff: place === all.length - 1, act: () => { this.board.shift(id, 1); } },
      { words: 'All columns as wide as usual', isOff: !isKnown, act: () => { void this.moves.pull(this.lane(), Object.fromEntries(Object.keys(this.lane().workflow?.widths ?? {}).map((column) => [column, null]))); } },
      null,
      { words: 'Take it off the board', more: 'its terminals stay', act: () => { void this.flows.takeOff(this.lane()); } },
    ], beside);
  }

  protected take(event: PointerEvent, place: number): void {
    if (event.button !== 0) return;
    event.preventDefault();
    const edge = event.currentTarget as HTMLElement;
    edge.setPointerCapture(event.pointerId);
    edge.focus({ preventScroll: true });
    this.pull.set({ place, from: event.clientX, was: this._now(), by: 0, isLetGo: false });
  }

  protected pullOn({ clientX }: PointerEvent): void {
    this.pull.update((pull) => (pull === null || pull.from === null || pull.isLetGo ? pull : { ...pull, by: (clientX - pull.from) / this._sizes.scale() }));
  }

  protected letGo(): void {
    const pull = this.pull();
    if (pull === null || pull.isLetGo) return;
    const over = Math.abs(pull.by) < HOLDS ? null : { ...pull, isLetGo: true };
    this.pull.set(over);
    if (over !== null) void this.moves.pull(this.lane(), this._pulled()).then(() => { this.pull.update((now) => (now === over ? null : now)); });
  }

  /** However long a key is held, it is one pull: it counts when the key is let go. */
  protected nudge(event: KeyboardEvent, place: number): void {
    const by = { ArrowLeft: -NUDGE, ArrowRight: NUDGE }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    const pull = this.pull();
    const held = pull === null || pull.isLetGo ? { place, from: null, was: this._now(), by: 0, isLetGo: false } : pull;
    this.pull.set({ ...held, by: held.by + by });
  }

  private _allAt(stage: string, who: string | null): readonly Card[] {
    return this.cards().filter((card) => isAt(card, this.lane().id, stage) && this.board.columnOf(card) === who);
  }

  private _isFor({ awaits }: Card, who: string): boolean {
    return awaits.some((one) => columnFor({ people: this.lane().workflow?.people ?? [] }, one.who) === who);
  }

  /** How wide the columns are now, whatever the file says. */
  private _now(): readonly number[] {
    return [...this._host.querySelectorAll<HTMLElement>('.rail')].map(({ offsetWidth }) => offsetWidth);
  }
}
