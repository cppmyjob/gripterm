import { ApplicationRef, ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type Address, inTheMiddle } from '@gripterm/core';
import { CONNECTION } from './connection/connection';
import { Desk } from './desk/desk';
import { CloseQuestion } from './terminals/close-question';
import { type Action, actionOf, belongsToTheBrowser } from './terminals/keys';
import { NewTerminal } from './terminals/new-terminal';
import { ScreenView } from './terminals/screen-view';
import { StoppedBar } from './terminals/stopped-bar';
import { TerminalHead } from './terminals/terminal-head';
import { TerminalList } from './terminals/terminal-list';

/** The whole window: everybody on the left, one terminal on the right. */
@Component({
  selector: 'g-app',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CloseQuestion, NewTerminal, ScreenView, StoppedBar, TerminalHead, TerminalList],
  providers: [Desk],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly desk = inject(Desk);
  protected readonly connection = inject(CONNECTION);
  /** What the person is doing instead of talking to an agent. */
  protected readonly doing = signal<'close' | 'new' | 'rename' | null>(null);
  protected readonly creating = computed(() => this.desk.letter() !== null && (this.doing() === 'new' || this.desk.terminals().length === 0));
  protected readonly covered = computed(() => this.creating() || this.doing() === 'close');
  protected readonly ended = computed(() => {
    const state = this.desk.chosen()?.state;
    return state?.kind === 'stopped' ? state : null;
  });

  constructor() {
    const title = inject(Title);
    effect(() => { title.setTitle(this.desk.waiting() === 0 ? 'Gripterm' : `(${this.desk.waiting()}) Gripterm`); });
    this._listen();
  }

  protected choose(address: Address): void {
    this.doing.set(null);
    this.desk.choose(address);
  }

  protected goToTheOneWhoWaits(): void {
    this._do({ kind: 'next-waiting' });
  }

  protected askToClose(): void {
    if (this.ended() === null) this.doing.set('close');
    else this.close(true);
  }

  protected close(sure: boolean): void {
    this.doing.set(null);
    const terminal = this.desk.chosen()?.address;
    if (sure && terminal !== undefined) void this.desk.ask({ kind: 'close', terminal });
  }

  protected rename(name: string | null): void {
    this.doing.set(null);
    const terminal = this.desk.chosen()?.address;
    if (name !== null && terminal !== undefined) void this.desk.ask({ kind: 'rename', terminal, name });
  }

  protected restart(fresh: boolean): void {
    const terminal = this.desk.chosen()?.address;
    if (terminal !== undefined) void this.desk.ask({ kind: 'restart', terminal, fresh });
  }

  private _do(action: Action): void {
    if (action.kind === 'new') { this.doing.set('new'); return; }
    if (this.desk.chosen() === null) return;
    if (action.kind === 'rename') { this.doing.set('rename'); return; }
    if (action.kind === 'close') { this.askToClose(); return; }
    this.doing.set(null);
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
    const pressed = (event: KeyboardEvent): void => {
      if (belongsToTheBrowser(event)) event.preventDefault();
      const action = actionOf(event);
      if (action === null) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) this._do(action);
      draw();
    };
    const leaving = (event: Event): void => {
      if (this.connection.open() && this.desk.terminals().some(({ state }) => inTheMiddle(state))) event.preventDefault();
    };
    // The browser would open a file in a window of its own, and then closing this one ends nothing.
    const refused = (event: Event): void => { event.preventDefault(); };
    const gone = new AbortController();
    window?.addEventListener('keydown', pressed, { capture: true, signal: gone.signal });
    window?.addEventListener('keydown', draw, { signal: gone.signal });
    window?.addEventListener('click', draw, { signal: gone.signal });
    window?.addEventListener('beforeunload', leaving, { signal: gone.signal });
    window?.addEventListener('dragover', refused, { signal: gone.signal });
    window?.addEventListener('drop', refused, { signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
