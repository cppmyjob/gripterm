import { ApplicationRef, ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type Address, USUAL_SETTINGS, inTheMiddle, sameAddress } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { CONNECTION } from './connection/connection';
import { Questions } from './connection/questions';
import { Desk } from './desk/desk';
import { asWords, carried, carries } from './files/carried';
import { FileMenu, FileMenuList } from './files/file-menu';
import { FilesPanel } from './files/files-panel';
import { asEnding } from './files/lines';
import { Sheets } from './files/sheets';
import { Tree } from './files/tree';
import { FolderWork } from './files/work';
import { Errands, isUnderWay } from './git/errands';
import { OpenCommits } from './git/open-commits';
import { Attention } from './look/attention';
import { Notice } from './look/notice';
import { WhichFile, WhichFileList } from './look/which-file';
import { SettingsPanel } from './settings/settings-panel';
import { Sizes } from './settings/sizes';
import { CloseQuestion } from './terminals/close-question';
import { HandOver } from './terminals/hand-over';
import { type Action, actionOf, belongsToTheBrowser } from './terminals/keys';
import { Leads } from './terminals/leads';
import { LeavingOnes } from './terminals/leaving-ones';
import { NewTerminal } from './terminals/new-terminal';
import { Replies } from './terminals/replies';
import { ScreenView } from './terminals/screen-view';
import { StoppedBar } from './terminals/stopped-bar';
import { TerminalHead } from './terminals/terminal-head';
import { TerminalList } from './terminals/terminal-list';

/** Something the person has begun, and with which terminal. */
interface Begun {
  readonly kind: 'close' | 'new' | 'rename';
  readonly terminal: Address | undefined;
}
/** A message somebody has begun to write, and nobody sees it now. */
interface Unsent {
  readonly terminal: TerminalView;
  /** Not in the line of the agent itself, but in the one below a file. */
  readonly isBeside: boolean;
}
const SETTINGS: Action = { kind: 'settings' };
const SHUT_FILE: Action = { kind: 'shut-file' };
/** Where somebody writes a text. The keys of an editor are its own, also those a browser would take. */
const writes = (target: EventTarget | null): boolean => target instanceof Element && target.closest('.cm-editor') !== null;
/** Keys that press something or leave it. */
const ACTS: ReadonlySet<string> = new Set(['Enter', 'Escape', ' ']);
/**
 * A key is held, and what it did has taken the keyboard somewhere else. There it must not
 * press what nobody has read yet, or go on to an agent. Tab goes on: it moves by itself.
 */
const hasStrayed = ({ key, target }: KeyboardEvent, began: EventTarget | null): boolean => target !== began && (ACTS.has(key) || (target instanceof Element && target.closest('g-screen-view') !== null));
const same = (one: Address | undefined, other: Address | undefined): boolean => one !== undefined && other !== undefined && sameAddress(one, other);

/** The whole window: everybody on the left, one terminal beside them, and its files on the right when somebody wants them. */
@Component({
  selector: 'g-app',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CloseQuestion, FileMenuList, FilesPanel, LeavingOnes, NewTerminal, ScreenView, SettingsPanel, StoppedBar, TerminalHead, TerminalList, WhichFileList],
  providers: [Attention, Desk, Errands, FileMenu, FolderWork, HandOver, Leads, Notice, OpenCommits, Questions, Replies, Sheets, Sizes, Tree, WhichFile],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '[style.--rest]': 'rest()', '[style.--files.px]': 'files().open && desk.chosen() !== null ? files().width : 0', '[style.--terminal-text.px]': 'sizes.now()?.terminalText' },
})
export class App {
  protected readonly desk = inject(Desk);
  protected readonly connection = inject(CONNECTION);
  protected readonly sizes = inject(Sizes);
  protected readonly sheets = inject(Sheets);
  protected readonly attention = inject(Attention);
  protected readonly which = inject(WhichFile);
  protected readonly menu = inject(FileMenu);
  protected readonly leads = inject(Leads);
  protected readonly notice = inject(Notice);
  protected readonly errands = inject(Errands);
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
  /** The file lies over the terminal, unless the person is doing something there. */
  protected readonly wide = computed(() => this.sheets.wide() && this.doing() === null && !this.creating());
  /** Neither the mouse nor the keyboard gets into the terminal. */
  protected readonly covered = computed(() => this.creating() || this.doing() === 'close' || this.adjusting() || this.wide());
  /** Every key is for the agent. */
  protected readonly talking = computed(() => this.doing() === null && !this.adjusting() && !this.attention.amongFiles() && !this.wide());
  /** Escape takes a file away that has just come from the screen. The agent would stop its work for that key. */
  protected readonly shuts = computed(() => this.leads.isFresh() && this.files().open && this.talking() && this.which.asked() === null && this.menu.asked() === null);
  /** A line of an agent is seen in its terminal, when that is in front and nothing covers it; the words below a file as long as that has the whole width. */
  protected readonly unsent = computed<readonly Unsent[]>(() => {
    const isHidden = (terminal: TerminalView, covers: boolean): boolean => terminal !== this.desk.chosen() || covers;
    const lines = this.desk.terminals().filter((terminal) => terminal.begun && isHidden(terminal, this.covered()));
    const below = this._replies.begun().filter((terminal) => isHidden(terminal, !this.wide()));
    return [...lines.map((terminal) => ({ terminal, isBeside: false })), ...below.map((terminal) => ({ terminal, isBeside: true }))];
  });
  /** Whose they are. */
  protected readonly unsentOf = computed(() => this.unsent().map(({ terminal }) => terminal.name).join(', '));
  protected readonly files = computed(() => this.sizes.files());
  /** How large everything is but the terminals. */
  protected readonly rest = computed(() => (this.sizes.now() ?? USUAL_SETTINGS).rest / 100);

  private readonly _handOver = inject(HandOver);
  private readonly _replies = inject(Replies);
  private readonly _begun = signal<Begun | null>(null);
  /** The key that was pressed the last, and what it has meant. */
  private _last: { readonly code: string; readonly action: Action | null } = { code: '', action: null };
  private readonly _deeds: { readonly [Kind in Action['kind']]: (action: Extract<Action, { kind: Kind }>) => void } = {
    settings: () => { this.adjusting.update((open) => !open); },
    new: () => { this.begin('new'); },
    rename: () => { this.begin('rename'); },
    close: () => { this.askToClose(); },
    'bring-back': () => { const last = this.desk.leaving().at(-1); if (last !== undefined) void this.bringBack(last.address); },
    move: ({ way }) => { this.desk.step(way); },
    files: () => { this.showFiles(!this.files().open); },
    'full-width': () => { this._turnWidth(); },
    'give-path': () => { this._givePath(); },
    'next-part': () => { this.attention.goOn(); },
    'shut-file': () => { this.sheets.shut(); },
    go: ({ place }) => { this.begin(null); this.desk.chooseAt(place); this._uncover(); },
    'next-waiting': () => { this.begin(null); this.desk.chooseNextWaiting(); this._uncover(); },
  };

  constructor() {
    const title = inject(Title);
    effect(() => { title.setTitle(this.desk.waiting() === 0 ? 'Gripterm' : `(${this.desk.waiting()}) Gripterm`); });
    this._listen();
  }

  protected begin(kind: Begun['kind'] | null): void {
    this.adjusting.set(false);
    this.attention.toTheTerminal();
    this._begun.set(kind === null ? null : { kind, terminal: this.desk.chosen()?.address });
  }

  /** It is over by itself, maybe while the person is at the settings. Those stay. */
  protected finish(): void {
    this._begun.set(null);
  }

  protected choose(address: Address): void {
    this.begin(null);
    this.desk.choose(address);
    this._uncover();
  }

  /** The person goes on with the terminal in front, wherever the keyboard is now. */
  protected goOn(): void {
    const terminal = this.desk.chosen();
    this.attention.toTheTerminal();
    if (terminal !== null) this.desk.choose(terminal.address);
  }

  protected showFiles(open: boolean): void {
    if (!open) this.attention.toTheTerminal();
    this.sizes.arrange({ open });
  }

  /** The files with something that is not saved, one after the other. */
  protected showUnsaved(): void {
    const unsaved = this.sheets.unsaved();
    const next = unsaved[(unsaved.indexOf(this.sheets.front()?.path ?? '') + 1) % unsaved.length];
    if (next !== undefined) this.sheets.open(next);
  }

  /** The first message nobody sees is there again. A file that was closed meanwhile is opened for that. */
  protected showUnsent({ terminal, isBeside }: Unsent): void {
    this.choose(terminal.address);
    const { beside } = this._replies.reply();
    if (isBeside && this.sheets.front() === null && beside !== null) this.sheets.open(beside);
    else if (isBeside && !this.files().open) this.showFiles(true);
    this.sheets.widen(isBeside);
  }

  protected goToTheOneWhoWaits(): void {
    this._do({ kind: 'next-waiting' });
  }

  /** Nothing is lost with one that is free, and whoever has closed the wrong one has it back with a press. */
  protected askToClose(): void {
    const terminal = this.desk.chosen();
    // Behind the form for a new one nobody sees which one that would be.
    if (terminal === null || this.creating()) return;
    const isBusy = inTheMiddle(terminal.state);
    this.begin(isBusy ? 'close' : null);
    if (!isBusy) this._end(terminal);
  }

  protected async bringBack(terminal: Address): Promise<void> {
    const { opened } = await this.desk.ask({ kind: 'bring-back', terminal });
    if (opened !== null) this.choose(opened);
  }

  protected close(sure: boolean): void {
    const terminal = this.desk.chosen();
    this.begin(null);
    if (sure && terminal !== null) this._end(terminal);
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

  protected over(event: DragEvent): void {
    if (carries(event) && this.desk.chosen() !== null) event.preventDefault();
  }

  /** A file from one of the lists. */
  protected take(event: DragEvent): void {
    if (carries(event)) void this._handOver.give(carried(event));
  }

  /** Whoever closes a busy one wants it to stop now. It may have become free while they were asked. */
  private _end({ address, state }: TerminalView): void {
    void this.desk.ask({ kind: inTheMiddle(state) ? 'close' : 'let-go', terminal: address });
  }

  /** What an agent asks is answered in its terminal. A file that lies over it steps aside. */
  private _uncover(): void {
    if (this.desk.chosen()?.state.kind === 'waiting') this.sheets.widen(false);
  }

  private _turnWidth(): void {
    const isWide = this.wide();
    if (!this.files().open) this.showFiles(true);
    this.sheets.widen(!isWide);
  }

  private _givePath(): void {
    const path = this.attention.row() ?? (this.files().open ? this.sheets.front()?.path ?? null : null);
    const lines = this.sheets.isOnTheDisk() ? this.attention.text?.lines() ?? null : null;
    if (path === null) this.notice.words.set('Which file? Open one, or go to it in the list of files.');
    else void this._handOver.give(asWords(`${path}${lines === null ? '' : asEnding(lines)}`));
  }

  /** A key that is still held after it has done its work means the same, and the agent does not hear the rest of it. */
  private _meantBy(event: KeyboardEvent): Action | null {
    const { code, repeat } = event;
    if (!repeat || code !== this._last.code) this._last = { code, action: this._meaningOf(event) };
    return this._last.action;
  }

  private _meaningOf(event: KeyboardEvent): Action | null {
    if (event.key === 'Escape' && this.adjusting()) return SETTINGS;
    if (event.key === 'Escape' && this.shuts()) return SHUT_FILE;
    const action = actionOf(event);
    // While nobody can be brought back that key is for the agent.
    return action?.kind === 'bring-back' && this.desk.leaving().length === 0 ? null : action;
  }

  private _do(action: Action): void {
    // The others are about the terminal in front.
    if (this.desk.chosen() === null && !['bring-back', 'new', 'settings'].includes(action.kind)) return;
    (this._deeds[action.kind] as (action: Action) => void)(action);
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
      if ((belongsToTheBrowser(event) && !writes(event.target)) || event.key === 'Alt') event.preventDefault();
      const action = this._meantBy(event);
      if (action === null) return;
      take(event);
      if (!event.repeat) this._do(action);
      draw();
    };
    // Alt that is let go would take the keys to the menu of the browser.
    const released = (event: KeyboardEvent): void => { if (event.key === 'Alt') event.preventDefault(); };
    const leaving = (event: Event): void => {
      const isLost = this.sheets.unsaved().length > 0 || this.errands.all().some(isUnderWay) || this._replies.begun().length > 0 || this.desk.terminals().some(({ begun, state }) => begun || inTheMiddle(state));
      if (this.connection.open() && isLost) event.preventDefault();
    };
    // What the editor has not taken for itself.
    const left = (event: KeyboardEvent): void => {
      if (belongsToTheBrowser(event)) event.preventDefault();
      draw();
    };
    // The browser would open a file in a window of its own, and so do some things in its menu. Then closing this one ends nothing.
    const refused = (event: Event): void => { event.preventDefault(); };
    // Whoever takes what is dragged has said so by now. The mouse shows that nobody else does.
    const dragged = (event: DragEvent): void => {
      const given = event.defaultPrevented ? null : event.dataTransfer;
      refused(event);
      if (given) given.dropEffect = 'none';
    };
    const gone = new AbortController();
    window?.addEventListener('keydown', pressed, { capture: true, signal: gone.signal });
    window?.addEventListener('keyup', released, { capture: true, signal: gone.signal });
    window?.addEventListener('keydown', left, { signal: gone.signal });
    window?.addEventListener('click', draw, { signal: gone.signal });
    window?.addEventListener('beforeunload', leaving, { signal: gone.signal });
    window?.addEventListener('dragover', dragged, { signal: gone.signal });
    window?.addEventListener('drop', refused, { signal: gone.signal });
    window?.addEventListener('contextmenu', refused, { signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
