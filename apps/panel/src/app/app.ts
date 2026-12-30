import { ApplicationRef, ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, computed, inject } from '@angular/core';
import { type Address, USUAL_SETTINGS, inTheMiddle, sameAddress } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { CONNECTION } from './connection/connection';
import { Questions } from './connection/questions';
import { Desk } from './desk/desk';
import { bringsFiles, carried, carries } from './files/carried';
import { FileMenu, FileMenuList } from './files/file-menu';
import { FilesPanel } from './files/files-panel';
import { Sheets } from './files/sheets';
import { Tree } from './files/tree';
import { FolderWork } from './files/work';
import { Errands, isUnderWay } from './git/errands';
import { OpenCommits } from './git/open-commits';
import { Attention } from './look/attention';
import { Doing } from './look/doing';
import { Notice } from './look/notice';
import { WhichFile, WhichFileList } from './look/which-file';
import { WindowSign } from './look/window-sign';
import { SettingsPanel } from './settings/settings-panel';
import { Sizes } from './settings/sizes';
import { CloseQuestion } from './terminals/close-question';
import { Draft } from './terminals/draft';
import { HandOver } from './terminals/hand-over';
import { Hands } from './terminals/hands';
import { type Action, actionOf, belongsToTheBrowser } from './terminals/keys';
import { Leads } from './terminals/leads';
import { LeavingOnes } from './terminals/leaving-ones';
import { NewTerminal } from './terminals/new-terminal';
import { Replies } from './terminals/replies';
import { Rounds } from './terminals/rounds';
import { ScreenView } from './terminals/screen-view';
import { Sight } from './terminals/sight';
import { StoppedBar } from './terminals/stopped-bar';
import { TerminalHead } from './terminals/terminal-head';
import { TerminalList } from './terminals/terminal-list';
import { WritesOnBar } from './terminals/writes-on-bar';
import type { WrittenDown } from './terminals/writing-down';

/** A message somebody has begun to write, and nobody sees it now. */
interface Unsent {
  /** Null for one that is not there yet: its form is. */
  readonly terminal: TerminalView | null;
  /** Not in the line of the agent itself, but in the one below a file. */
  readonly isBeside: boolean;
}
/** Its agent has not heard yet what came of others, or what they have written. */
const isToHear = ({ owed, mail }: TerminalView): boolean => owed.length + mail.length > 0;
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

/** The whole window: everybody on the left, one terminal beside them, and its files on the right when somebody wants them. */
@Component({
  selector: 'g-app',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CloseQuestion, FileMenuList, FilesPanel, LeavingOnes, NewTerminal, ScreenView, SettingsPanel, StoppedBar, TerminalHead, TerminalList, WhichFileList, WritesOnBar],
  providers: [Attention, Desk, Doing, Draft, Errands, FileMenu, FolderWork, HandOver, Hands, Leads, Notice, OpenCommits, Questions, Replies, Rounds, Sheets, Sight, Sizes, Tree, WhichFile, WindowSign],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '[style.--rest]': 'rest()', '[style.--files.px]': 'hasFiles() ? files().width : 0', '[style.--terminal-text.px]': 'sizes.now()?.terminalText' },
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
  protected readonly doing = inject(Doing);
  protected readonly ended = computed(() => {
    const state = this.desk.chosen()?.state;
    return state?.kind === 'stopped' ? state : null;
  });
  /** Escape takes a file away that has just come from the screen. The agent would stop its work for that key. */
  protected readonly shuts = computed(() => this.leads.isFresh() && this.files().open && this.doing.talking() && this.which.asked() === null && this.menu.asked() === null);
  /** A line of an agent is seen in its terminal, when that is in front and nothing covers it; the words below a file as long as that has the whole width. */
  protected readonly unsent = computed<readonly Unsent[]>(() => {
    const isHidden = (terminal: TerminalView, covers: boolean): boolean => terminal !== this.desk.chosen() || covers;
    // One that only starts takes its first words in a moment. What an agent is still to hear from Gripterm stands above its terminal.
    const holds = (terminal: TerminalView): boolean => isToHear(terminal) || (terminal.begun && terminal.state.kind !== 'starting');
    const lines = this.desk.terminals().filter((terminal) => holds(terminal) && isHidden(terminal, this.doing.covered()));
    const below = this._replies.begun().filter((terminal) => isHidden(terminal, !this.doing.wide()));
    const form = this._draft.isBegun() && !this.doing.creating() ? [{ terminal: null, isBeside: false }] : [];
    return [...form, ...lines.map((terminal) => ({ terminal, isBeside: false })), ...below.map((terminal) => ({ terminal, isBeside: true }))];
  });
  /** Whose they are. */
  protected readonly unsentOf = computed(() => this.unsent().map(({ terminal }) => terminal?.name ?? 'New terminal').join(', '));
  protected readonly files = computed(() => this.sizes.files());
  /** Without a terminal there is only the one somebody has come back for. */
  protected readonly hasFiles = computed(() => this.files().open && (this.desk.chosen() !== null || this.sheets.front() !== null));
  /** How large everything is but the terminals. */
  protected readonly rest = computed(() => (this.sizes.now() ?? USUAL_SETTINGS).rest / 100);

  private readonly _draft = inject(Draft);
  private readonly _handOver = inject(HandOver);
  private readonly _replies = inject(Replies);
  private readonly _rounds = inject(Rounds);
  /** The number that was pressed the last, as long as Alt is held. */
  private _held: number | null = null;
  /** The key that was pressed the last, and what it has meant. */
  private _last: { readonly code: string; readonly action: Action | null } = { code: '', action: null };
  private readonly _deeds: { readonly [Kind in Action['kind']]: (action: Extract<Action, { kind: Kind }>) => void } = {
    settings: () => { this.doing.adjusting.update((open) => !open); },
    new: () => { this.doing.begin('new'); },
    rename: () => { this.doing.begin('name'); },
    close: () => { this.askToClose(); },
    'close-finished': () => { this._withTheChosen((terminal) => { this.closeFinished(terminal); }); },
    'bring-back': () => { const last = this.desk.leaving().at(-1); if (last !== undefined) void this.bringBack(last.address); },
    move: ({ way }) => { this.desk.step(way); },
    files: () => { this.showFiles(!this.files().open); },
    'full-width': () => { this._turnWidth(); },
    'give-path': () => { this._givePath(); },
    'next-part': () => { this.attention.goOn(); },
    'shut-file': () => { this.sheets.shut(); },
    go: ({ place }) => { this._goTo(place); },
    'next-waiting': () => { this._rounds.next(); },
    dismiss: () => { this._withTheChosen((terminal) => { this.dismiss(terminal); }); },
  };

  /** A key that has nothing to do now is for the agent. */
  private readonly _isIdle: Readonly<Partial<Record<Action['kind'], () => boolean>>> = {
    'bring-back': () => this.desk.leaving().length === 0,
    'close-finished': () => this.desk.finished().length === 0,
    dismiss: () => !this.desk.canDismiss() || this.doing.creating(),
  };

  constructor() {
    inject(WindowSign);
    inject(Sight);
    inject(Hands);
    this._listen();
  }

  protected choose(address: Address): void {
    this.doing.begin(null);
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
    // Whoever comes for it wants to save it, or to go on.
    this.attention.toTheFile();
  }

  /** The first message nobody sees is there again. A file that was closed meanwhile is opened for that. */
  protected showUnsent({ terminal, isBeside }: Unsent): void {
    if (terminal === null) { this.doing.begin('new'); return; }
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
    if (terminal === null || this.doing.creating()) return;
    const isBusy = inTheMiddle(terminal.state);
    this.doing.begin(isBusy ? 'close' : null);
    if (!isBusy) this._end(terminal);
  }

  /** All in the group of this one who have done their work. When the one in front goes too, the first of the group comes there. */
  protected closeFinished(terminal: Address): void {
    const [chosen, group] = [this.desk.chosen(), this.desk.group()];
    const [first] = group;
    const isThere = group.some(({ address }) => sameAddress(address, terminal));
    if (isThere && chosen?.canGo === true && first?.canGo === false) this.choose(first.address);
    void this.desk.ask({ kind: 'close-finished', terminal });
  }

  /** Nobody has to come for what this one is marked with. */
  protected dismiss(terminal: Address): void {
    void this.desk.ask({ kind: 'dismiss', terminal });
  }

  protected async bringBack(terminal: Address): Promise<void> {
    const { opened } = await this.desk.ask({ kind: 'bring-back', terminal });
    if (opened !== null) this.choose(opened);
  }

  protected close(sure: boolean): void {
    const terminal = this.desk.chosen();
    this.doing.begin(null);
    if (sure && terminal !== null) this._end(terminal);
  }

  protected writeDown({ name, note }: WrittenDown): void {
    const terminal = this.doing.about();
    this.doing.finish();
    if (terminal !== undefined && name !== null) void this.desk.ask({ kind: 'rename', terminal, name });
    if (terminal !== undefined && note !== null) void this.desk.ask({ kind: 'note', terminal, note });
  }

  protected restart(fresh: boolean): void {
    const terminal = this.desk.chosen()?.address;
    if (terminal !== undefined) void this.desk.ask({ kind: 'restart', terminal, fresh });
  }

  protected over(event: DragEvent): void {
    if (carries(event) || bringsFiles(event)) event.preventDefault();
  }

  /** A file from one of the lists, or from another program. */
  protected take(event: DragEvent): void {
    if (carries(event)) void this._handOver.give(carried(event));
    else if (bringsFiles(event)) void this._handOver.bring([...event.dataTransfer?.files ?? []]);
  }

  /** Whoever closes a busy one wants it to stop now. It may have become free while they were asked. */
  private _end({ address, state }: TerminalView): void {
    void this.desk.ask({ kind: inTheMiddle(state) ? 'close' : 'let-go', terminal: address });
  }

  /** What calls the person there is in the terminal. A file that lies over it steps aside. */
  private _uncover(): void {
    if ((this.desk.chosen()?.call ?? null) !== null) this.sheets.widen(false);
  }

  /** Pressed again while Alt is held, the number leads on through its group. */
  /** A key is about the terminal in front. Behind the form for a new one nobody sees which one that would be. */
  private _withTheChosen(does: (terminal: Address) => void): void {
    const terminal = this.desk.chosen();
    if (terminal !== null && !this.doing.creating()) does(terminal.address);
  }

  private _goTo(place: number): void {
    this.doing.begin(null);
    if (this._held === place) this.desk.chooseNextAt(place);
    else this.desk.chooseAt(place);
    this._held = place;
    this._uncover();
  }

  private _turnWidth(): void {
    const isWide = this.doing.wide();
    if (!this.files().open) this.showFiles(true);
    this.sheets.widen(!isWide);
  }

  private _givePath(): void {
    const path = this.attention.row() ?? (this.files().open ? this.sheets.front()?.path ?? null : null);
    if (path === null) this.notice.words.set('Which file? Open one, or go to it in the list of files.');
    else void this._handOver.give(path, this._handOver.asPlace(path));
  }

  /** A key that is still held after it has done its work means the same, and the agent does not hear the rest of it. */
  private _meantBy(event: KeyboardEvent): Action | null {
    const { code, repeat } = event;
    if (!repeat || code !== this._last.code) this._last = { code, action: this._meaningOf(event) };
    return this._last.action;
  }

  private _meaningOf(event: KeyboardEvent): Action | null {
    if (event.key === 'Escape' && this.doing.adjusting()) return SETTINGS;
    if (event.key === 'Escape' && this.shuts()) return SHUT_FILE;
    const action = actionOf(event);
    return action !== null && this._isIdle[action.kind]?.() === true ? null : action;
  }

  private _do(action: Action): void {
    // The others are about the terminal in front, or about the files beside it. Without a terminal there may be one of them.
    if (this.desk.chosen() === null && ![...(this.hasFiles() ? ['files', 'give-path', 'next-part'] : []), 'bring-back', 'new', 'settings'].includes(action.kind)) return;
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
      if (hasStrayed(event, began) || this.desk.hasSlipped) { take(event); return; }
      if ((belongsToTheBrowser(event) && !writes(event.target)) || event.key === 'Alt') event.preventDefault();
      const action = this._meantBy(event);
      if (action === null) { this.attention.keyAt = Date.now(); return; }
      take(event);
      if (!event.repeat) this._do(action);
      draw();
    };
    // Alt that is let go would take the keys to the menu of the browser.
    const released = (event: KeyboardEvent): void => {
      if (event.key !== 'Alt') return;
      event.preventDefault();
      this._held = null;
    };
    const leaving = (event: Event): void => {
      const isLost = this.sheets.unsaved().length > 0 || this.errands.all().some(isUnderWay) || this._replies.begun().length > 0 || this._draft.isBegun() || this.desk.terminals().some((one) => one.begun || isToHear(one) || one.asks !== null || inTheMiddle(one.state));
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
    // Alt is let go in another window, and nobody hears of it here.
    window?.addEventListener('blur', () => { this._held = null; }, { signal: gone.signal });
    window?.addEventListener('click', draw, { signal: gone.signal });
    window?.addEventListener('beforeunload', leaving, { signal: gone.signal });
    window?.addEventListener('dragover', dragged, { signal: gone.signal });
    window?.addEventListener('drop', refused, { signal: gone.signal });
    window?.addEventListener('contextmenu', refused, { signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
