import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, afterRenderEffect, computed, inject, signal } from '@angular/core';
import { Desk } from '../desk/desk';
import { givesTheKeyboardBack } from '../look/gives-back';
import { layBeside } from '../look/lay-beside';
import { Sizes } from '../settings/sizes';
import { isFirst } from '../terminals/presses';
import { Board } from './board';
import { type DoneOne, DoneOnes } from './done-ones';
import { calledAs } from './flows';
import { Moves } from './moves';
import { spelled } from './trails';

const DAY = 86_400_000;
/** Made once: there may be thousands of them, and each is asked for both every second. */
const [IN_DAYS, IN_MINUTES] = [new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })];
const dayOf = (at: number): string => IN_DAYS.format(at);
const timeOf = ({ at }: DoneOne): string => IN_MINUTES.format(at);
const inDays = (ms: number): string => { const days = Math.floor(ms / DAY); return `${days} ${days === 1 ? 'day' : 'days'}`; };
/** "took 5 h 10 min". Empty when nobody knows. */
function tookOf({ stages }: DoneOne): string {
  const ms = stages.reduce((sum, one) => sum + one.ms, 0);
  return ms === 0 ? '' : `took ${ms < DAY ? spelled(ms) : inDays(ms)}`;
}
/** "Plan 25 min \u00B7 Code 2 h 40 min, 2 times". */
const whereOf = ({ stages }: DoneOne): string => stages.map(({ name, ms, times }) => `${name} ${spelled(ms)}${times === 1 ? '' : `, ${times} times`}`).join(' \u00B7 ');

/** What is done in a workflow, day by day. A press on one says how long it was where, and it can be opened again. */
@Component({
  selector: 'g-done-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (day of days(); track day.name) {
      <h4>{{ day.name }}</h4>
      @for (one of day.all; track one.address.number; let first = $first) {
        @let isOpen = opened().has(one.address.number);
        <section [class.open]="isOpen">
          <button type="button" class="one" [attr.aria-expanded]="isOpen" [title]="whereOf(one)" (click)="isFirst($event) && turn(one)"><b>{{ one.name }}</b><span>{{ tookOf(one) }}</span><time>{{ timeOf(one) }}</time></button>
          @if (isOpen) {
            @if (whereOf(one); as where) { <p>{{ where }}</p> }
            <button type="button" class="deed" title="Its card is on the board again, and the same conversation goes on" (click)="isFirst($event) && again(one)">Open again</button>
            <button type="button" class="deed" title="Nothing is left of it here. Its conversation stays with its agent" (click)="isFirst($event) && drop(one)">Take it out of the list</button>
          }
        </section>
      }
    }
    @if (done.refused(); as why) { <p role="alert">{{ why }}</p> } @else if (done.all()?.length === 0) { <p>Nothing is done here.</p> }
    @if (done.isMore()) { <button type="button" class="quiet" (click)="isFirst($event) && earlier()">Earlier</button> }
  `,
  styles: `
    :host { position: fixed; z-index: 3; display: grid; width: min(430px, calc(100vw / var(--rest) - 16px)); max-height: calc(80vh / var(--rest)); overflow: auto; padding: 8px 0 10px; border: 1px solid var(--bar); border-radius: 8px; background: var(--side); box-shadow: 0 8px 24px var(--shade-deep); outline: 0; scrollbar-width: thin; scrollbar-color: var(--pick) transparent; }
    h4 { margin: 0; padding: 8px 14px 3px; color: var(--dim); font: 400 13px/1.3 var(--text); }
    section.open { padding-bottom: 8px; background: var(--field); }
    .one { display: grid; grid-template-columns: minmax(0, 1fr) auto 48px; gap: 14px; align-items: baseline; width: 100%; min-height: 28px; padding: 4px 14px; border-radius: 0; background: none; font: 400 13px/1.35 var(--text); text-align: left; }
    .one:hover { background: var(--pick); }
    .one:focus-visible { outline-offset: -2px; }
    b { overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    span, time { color: var(--dim); font-size: 12.5px; white-space: nowrap; }
    time { font-variant-numeric: tabular-nums; text-align: right; }
    p { margin: 0; padding: 2px 14px 6px; color: var(--dim); font-size: 12.5px; line-height: 1.4; }
    .deed { min-height: 26px; margin-left: 14px; padding: 0 10px; background: var(--pick); font-size: 12.5px; }
    .deed + .deed { margin-left: 6px; background: none; }
    .deed:hover { background: var(--veil-hot); }
    .quiet { justify-self: start; min-height: 28px; margin: 6px 0 0 4px; padding: 0 10px; }
  `,
  host: { role: 'dialog', tabindex: '-1', '[attr.aria-label]': "'Done in ' + name()", '(keydown)': 'pressed($event)' },
})
export class DoneList {
  protected readonly done = inject(DoneOnes);
  protected readonly isFirst = isFirst;
  protected readonly timeOf = timeOf;
  protected readonly tookOf = tookOf;
  protected readonly whereOf = whereOf;
  /** More is said of these. */
  protected readonly opened = signal<ReadonlySet<number>>(new Set());
  protected readonly name = computed(() => { const lane = this._board.lanes().find(({ id }) => id === this.done.asked()?.lane); return lane === undefined ? '' : calledAs(lane); });
  protected readonly days = computed(() => {
    const { now } = this._desk.clock();
    const names: Readonly<Record<string, string>> = { [dayOf(now - DAY)]: 'Yesterday', [dayOf(now)]: 'Today' };
    return [...Map.groupBy(this.done.all() ?? [], ({ at }) => dayOf(at))].map(([day, all]) => ({ name: names[day] ?? day, all }));
  });

  private readonly _board = inject(Board);
  private readonly _desk = inject(Desk);
  private readonly _moves = inject(Moves);
  private readonly _sizes = inject(Sizes);
  private readonly _document = inject(DOCUMENT);
  private readonly _list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    givesTheKeyboardBack();
    afterRenderEffect(() => {
      const [asked, all, active] = [this.done.asked(), this.done.all(), this._document.activeElement];
      if (asked !== null) layBeside(this._list, asked.beside, this._sizes.scale());
      // The keyboard is with the first one as soon as that is there.
      if (active === this._list || !this._list.contains(active)) ((all === null ? null : this._list.querySelector('button')) ?? this._list).focus();
    });
    const away = (event: Event): void => { if (!(event.target instanceof Node && this._list.contains(event.target))) this._shut(); };
    this._document.addEventListener('pointerdown', away, { capture: true });
    inject(DestroyRef).onDestroy(() => { this._document.removeEventListener('pointerdown', away, { capture: true }); });
  }

  protected turn({ address: { number } }: DoneOne): void {
    this.opened.update((all) => new Set(all.has(number) ? [...all].filter((one) => one !== number) : [...all, number]));
  }

  protected again(one: DoneOne): void {
    this._shut();
    void this._moves.openAgain(one.address);
  }

  protected drop(one: DoneOne): void {
    this._list.focus();
    void this._moves.dropDone(one);
  }

  protected earlier(): void {
    this._list.focus();
    void this.done.more();
  }

  protected pressed(event: KeyboardEvent): void {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (step === undefined) this._shut();
    else this._go(step);
  }

  private _shut(): void {
    this.done.asked.set(null);
  }

  private _go(step: number): void {
    const all = [...this._list.querySelectorAll('button')];
    all.at((all.indexOf(this._document.activeElement as HTMLButtonElement) + step) % all.length)?.focus();
  }
}
