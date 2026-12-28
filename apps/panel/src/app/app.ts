import { ApplicationRef, ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type Address, USUAL_SETTINGS, inTheMiddle, sameAddress } from '@gripterm/core';
import { CONNECTION } from './connection/connection';
import { Desk } from './desk/desk';
import { SettingsPanel } from './settings/settings-panel';
import { Sizes } from './settings/sizes';
import { CloseQuestion } from './terminals/close-question';
import { type Action, actionOf, belongsToTheBrowser } from './terminals/keys';
import { NewTerminal } from './terminals/new-terminal';
import { ScreenView } from './terminals/screen-view';
import { StoppedBar } from './terminals/stopped-bar';
import { TerminalHead } from './terminals/terminal-head';
import { TerminalList } from './terminals/terminal-list';

/** Something the person has begun, and with which terminal. */
interface Begun {
  readonly kind: 'close' | 'new' | 'rename';
  readonly terminal: Address | undefined;
}
const SETTINGS: Action = { kind: 'settings' };
/** Keys that press something or leave it. */
const ACTS: ReadonlySet<string> = new Set(['Enter', 'Escape', ' ']);
/**
 * A key is held, and what it did has taken the keyboard somewhere else. There it must not
 * press what nobody has read yet, or go on to an agent. Tab goes on: it moves by itself.
 */
const hasStrayed = ({ key, target }: KeyboardEvent, began: EventTarget | null): boolean => target !== began && (ACTS.has(key) || (target instanceof Element && target.closest('g-screen-view') !== null));
const same = (one: Address | undefined, other: Address | undefined): boolean => one !== undefined && other !== undefined && sameAddress(one, other);

/** The whole window: everybody on the left, one terminal on the right. */
@Component({
  selector: 'g-app',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CloseQuestion, NewTerminal, ScreenView, SettingsPanel, StoppedBar, TerminalHead, TerminalList],
  providers: [Desk, Sizes],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '[style.--rest]': 'rest()' },
})
export class App {
  protected readonly desk = inject(Desk);
  protected readonly connection = inject(CONNECTION);
  /** What the person is doing instead of talking to an agent. It is over when another terminal comes to the front: a question about one must not be answered for another. */
  protected readonly doing = computed(() => {
    const begun = this._begun();
    return begun?.kind === 'new' || same(begun?.terminal, this.desk.chosen()?.address) ? begun?.kind ?? null : null;
  });
  protected readonly creating = computed(() => this.desk.letter() !== null && (this.doing() === 'new' || this.desk.terminals().length === 0));
  protected readonly ended = computed(() => {
    const state = this.desk.chosen()?.state;
    return state?.kind === 'stopped' ? state : null;
  });
  /** The settings are open. They lie over whatever the person is doing, and that stays as it is. */
  protected readonly adjusting = signal(false);
  /** Neither the mouse nor the keyboard gets into the terminal. */
  protected readonly covered = computed(() => this.creating() || this.doing() === 'close' || this.adjusting());
  /** Every key is for the agent. */
  protected readonly talking = computed(() => this.doing() === null && !this.adjusting());
  /** How large everything is but the terminals. */
  protected readonly rest = computed(() => (this._sizes.now() ?? USUAL_SETTINGS).rest / 100);

  private readonly _sizes = inject(Sizes);
  private readonly _begun = signal<Begun | null>(null);

  constructor() {
    const title = inject(Title);
    effect(() => { title.setTitle(this.desk.waiting() === 0 ? 'Gripterm' : `(${this.desk.waiting()}) Gripterm`); });
    this._listen();
  }

  protected begin(kind: Begun['kind'] | null): void {
    this.adjusting.set(false);
    this._begun.set(kind === null ? null : { kind, terminal: this.desk.chosen()?.address });
  }

  /** It is over by itself, maybe while the person is at the settings. Those stay. */
  protected finish(): void {
    this._begun.set(null);
  }

  protected choose(address: Address): void {
    this.begin(null);
    this.desk.choose(address);
  }

  protected goToTheOneWhoWaits(): void {
    this._do({ kind: 'next-waiting' });
  }

  protected askToClose(): void {
    this.begin('close');
    if (this.ended() !== null) this.close(true);
  }

  protected close(sure: boolean): void {
    const terminal = this._begun()?.terminal;
    this.begin(null);
    if (sure && terminal !== undefined) void this.desk.ask({ kind: 'close', terminal });
  }

  protected rename(name: string | null): void {
    const terminal = this._begun()?.terminal;
    this.finish();
    if (name !== null && terminal !== undefined) void this.desk.ask({ kind: 'rename', terminal, name });
  }

  protected restart(fresh: boolean): void {
    const terminal = this.desk.chosen()?.address;
    if (terminal !== undefined) void this.desk.ask({ kind: 'restart', terminal, fresh });
  }

  private _do(action: Action): void {
    if (action.kind === 'settings') { this.adjusting.update((open) => !open); return; }
    if (action.kind === 'new') { this.begin('new'); return; }
    if (this.desk.chosen() === null) return;
    if (action.kind === 'rename') { this.begin('rename'); return; }
    if (action.kind === 'close') { this.askToClose(); return; }
    if (action.kind === 'move') { this.desk.step(action.way); return; }
    this.begin(null);
    if (action.kind === 'go') this.desk.chooseAt(action.place);
    else this.desk.chooseNextWaiting();
  }

  /** Before anything on the page hears a key, the terminal above all: it would give it to the agent. */
  private _listen(): void {
    const window = inject(DOCUMENT).defaultView;
    const app = inject(ApplicationRef);
    // What a key or a click has changed is on the page before the next key comes. Otherwise a name
    // that is typed quickly begins in the terminal and ends in its field.
    const draw = (): void => { app.tick(); };
    // Neither the browser nor anybody on the page hears of it.
    const take = (event: Event): void => { event.preventDefault(); event.stopPropagation(); };
    let began: EventTarget | null = null;
    const pressed = (event: KeyboardEvent): void => {
      if (!event.repeat) began = event.target;
      if (hasStrayed(event, began)) { take(event); return; }
      if (belongsToTheBrowser(event) || event.key === 'Alt') event.preventDefault();
      const action = this.adjusting() && event.key === 'Escape' ? SETTINGS : actionOf(event);
      if (action === null) return;
      take(event);
      if (!event.repeat) this._do(action);
      draw();
    };
    // Alt that is let go would take the keys to the menu of the browser.
    const released = (event: KeyboardEvent): void => { if (event.key === 'Alt') event.preventDefault(); };
    const leaving = (event: Event): void => {
      if (this.connection.open() && this.desk.terminals().some(({ state }) => inTheMiddle(state))) event.preventDefault();
    };
    // The browser would open a file in a window of its own, and so do some things in its menu. Then closing this one ends nothing.
    const refused = (event: Event): void => { event.preventDefault(); };
    // Whoever takes what is dragged has said so by now. The mouse shows that nobody else does.
    const dragged = (event: DragEvent): void => {
      const carried = event.defaultPrevented ? null : event.dataTransfer;
      refused(event);
      if (carried) carried.dropEffect = 'none';
    };
    const gone = new AbortController();
    window?.addEventListener('keydown', pressed, { capture: true, signal: gone.signal });
    window?.addEventListener('keyup', released, { capture: true, signal: gone.signal });
    window?.addEventListener('keydown', draw, { signal: gone.signal });
    window?.addEventListener('click', draw, { signal: gone.signal });
    window?.addEventListener('beforeunload', leaving, { signal: gone.signal });
    window?.addEventListener('dragover', dragged, { signal: gone.signal });
    window?.addEventListener('drop', refused, { signal: gone.signal });
    window?.addEventListener('contextmenu', refused, { signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
