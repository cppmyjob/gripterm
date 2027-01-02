import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { type Address, inTheMiddle, sameAddress } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Board } from './board/board';
import { BoardView } from './board/board-view';
import { Bringing } from './board/bringing';
import { ByKeys } from './board/by-keys';
import { CardMenu } from './board/card-menu';
import { Carry } from './board/carry';
import { CarryRow } from './board/carry-row';
import { DoneList } from './board/done-list';
import { DoneOnes } from './board/done-ones';
import { Flows } from './board/flows';
import { Menu, MenuList } from './board/menu';
import { Moves } from './board/moves';
import { Note } from './board/note';
import { Offers } from './board/offers';
import { Sights } from './board/sights';
import { Trails } from './board/trails';
import { Stages } from './board/stages';
import { Tasks } from './board/tasks';
import { CONNECTION } from './connection/connection';
import { Questions } from './connection/questions';
import { Desk } from './desk/desk';
import { Shown } from './desk/shown';
import { bringsFiles, carried, carries } from './files/carried';
import { FileMenu, FileMenuList } from './files/file-menu';
import { FilesPanel } from './files/files-panel';
import { Noting } from './files/remarks/noting';
import { Remarks } from './files/remarks/remarks';
import { Sheets } from './files/sheets';
import { Tree } from './files/tree';
import { FolderWork } from './files/work';
import { Errands, isUnderWay } from './git/errands';
import { OpenCommits } from './git/open-commits';
import { Attention } from './look/attention';
import { Doing } from './look/doing';
import { Notice } from './look/notice';
import { WhichFile, WhichFileList } from './look/which-file';
import { hearTheWindow } from './look/window-events';
import { WindowSign } from './look/window-sign';
import { SettingsPanel } from './settings/settings-panel';
import { Sizes } from './settings/sizes';
import { CloseQuestion } from './terminals/close-question';
import { Draft } from './terminals/draft';
import { HandOver } from './terminals/hand-over';
import { Hands } from './terminals/hands';
import { type Action, actionOf } from './terminals/keys';
import { Leads } from './terminals/leads';
import { LeavingOnes } from './terminals/leaving-ones';
import { NewTerminal } from './terminals/new-terminal';
import { Models } from './terminals/models';
import { Replies } from './terminals/replies';
import { Rounds } from './terminals/rounds';
import { ScreenView } from './terminals/screen-view';
import { Sight } from './terminals/sight';
import { StoppedBar } from './terminals/stopped-bar';
import { TerminalHead } from './terminals/terminal-head';
import { TerminalList } from './terminals/terminal-list';
import { type Unsent, UnsentOnes } from './terminals/unsent';
import { WritesOnBar } from './terminals/writes-on-bar';
import type { WrittenDown } from './terminals/writing-down';
import { Keys } from './look/this-system';

const SETTINGS: Action = { kind: 'settings' };
const SHUT_FILE: Action = { kind: 'shut-file' };

/** The whole window: everybody on the left, one terminal beside them, and its files on the right when somebody wants them. */
@Component({
  selector: 'g-app',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BoardView, CloseQuestion, DoneList, FileMenuList, FilesPanel, Keys, LeavingOnes, MenuList, NewTerminal, Note, Noting, ScreenView, SettingsPanel, Stages, StoppedBar, TerminalHead, TerminalList, WhichFileList, WritesOnBar],
  providers: [Attention, Board, Bringing, ByKeys, CardMenu, Carry, CarryRow, Desk, Doing, DoneOnes, Draft, Errands, FileMenu, Flows, FolderWork, HandOver, Hands, Leads, Menu, Models, Moves, Notice, Offers, OpenCommits, Questions, Remarks, Replies, Rounds, Sheets, Shown, Sight, Sights, Sizes, Tasks, Trails, Tree, UnsentOnes, WhichFile, WindowSign],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '[style.--rest]': 'rest()', '[style.--files.px]': 'hasFiles() ? files().width : 0', '[style.--list.px]': 'sizes.list().width', '[style.--terminal-text.px]': 'sizes.now()?.terminalText' },
})
export class App {
  protected readonly desk = inject(Desk);
  protected readonly board = inject(Board);
  protected readonly connection = inject(CONNECTION);
  protected readonly sizes = inject(Sizes);
  protected readonly sheets = inject(Sheets);
  protected readonly attention = inject(Attention);
  protected readonly which = inject(WhichFile);
  protected readonly menu = inject(FileMenu);
  /** What can be done with a card or a workflow. */
  protected readonly aboutCards = inject(Menu);
  /** What is done in a workflow. */
  protected readonly done = inject(DoneOnes);
  protected readonly leads = inject(Leads);
  protected readonly notice = inject(Notice);
  protected readonly errands = inject(Errands);
  protected readonly doing = inject(Doing);
  protected readonly unsent = inject(UnsentOnes);
  protected readonly ended = computed(() => {
    const state = this.desk.chosen()?.state;
    return state?.kind === 'stopped' ? state : null;
  });
  /** Escape takes a file away that has just come from the screen. The agent would stop its work for that key. */
  protected readonly shuts = computed(() => this.leads.isFresh() && this.files().open && this.doing.talking() && this.which.asked() === null && this.menu.asked() === null);
  protected readonly files = computed(() => this.sizes.files());
  /** Without a terminal there is only the one somebody has come back for. */
  protected readonly hasFiles = computed(() => this.files().open && (this.desk.chosen() !== null || this.sheets.front() !== null));
  /** How large everything is but the terminals. */
  protected readonly rest = this.sizes.scale;

  private readonly _offers = inject(Offers);
  private readonly _draft = inject(Draft);
  private readonly _handOver = inject(HandOver);
  private readonly _moves = inject(Moves);
  private readonly _remarks = inject(Remarks);
  private readonly _replies = inject(Replies);
  private readonly _rounds = inject(Rounds);
  /** The number that was pressed the last, as long as Alt is held. */
  private _held: number | null = null;
  /** The key that was pressed the last, and what it has meant. */
  private _last: { readonly code: string; readonly action: Action | null } = { code: '', action: null };
  private readonly _deeds: { readonly [Kind in Action['kind']]: (action: Extract<Action, { kind: Kind }>) => void } = {
    board: () => { this.turnBoard(); },
    settings: () => { this.doing.adjusting.update((open) => !open); },
    new: () => { this.doing.begin('new'); },
    rename: () => { this.doing.begin('name'); },
    close: () => { this.askToClose(); },
    'close-finished': () => { this._withTheChosen((terminal) => { this.closeFinished(terminal); }); },
    'bring-back': () => { this._takeBack(); },
    move: ({ way }) => { this.desk.step(way); },
    files: () => { this.showFiles(!this.files().open); },
    'full-width': () => { this._turnWidth(); },
    'give-path': () => { this._givePath(); },
    remark: () => { this._remarks.begin(); },
    'next-part': () => { this.attention.goOn(); },
    'shut-file': () => { this.sheets.shut(); },
    go: ({ place }) => { this._goTo(place); },
    'next-waiting': () => { this._rounds.next(); },
    dismiss: () => { this._withTheChosen((terminal) => { this.dismiss(terminal); }); },
  };

  /** The same keys on the board. The others are about the terminal in front or about what lies below the board, and do nothing there. */
  private readonly _onBoard: Readonly<Partial<Record<Action['kind'], () => void>>> = {
    'bring-back': () => { void this._moves.undo(); },
    close: () => { const card = this.board.outlined(); if (card !== null) this._moves.close(card); },
  };
  private readonly _aboutAll: ReadonlySet<Action['kind']> = new Set(['board', 'go', 'new', 'next-waiting', 'settings']);

  /** A key that has nothing to do now is for the agent. */
  private readonly _isIdle: Readonly<Partial<Record<Action['kind'], () => boolean>>> = {
    'bring-back': () => this.desk.returning().length === 0 && !this._moves.isLast(),
    'close-finished': () => this.desk.finished().length === 0,
    dismiss: () => !this.desk.canDismiss() || this.doing.creating(),
    remark: () => !this._remarks.isThere(),
  };

  constructor() {
    inject(WindowSign);
    inject(Sight);
    inject(Hands);
    // Nobody can shut a list that lies over the board and is about what is below it.
    effect(() => {
      if (!this.doing.onBoard()) return;
      this.menu.asked.set(null);
      this.which.asked.set(null);
    });
    let first = 0;
    const isStray = ({ type, detail }: MouseEvent): boolean => {
      if (type === 'click' && detail === 1) first = Date.now();
      return detail > 1 && this.board.switchedAt >= first;
    };
    hearTheWindow({ isDeaf: () => this.desk.hasSlipped && !this.doing.onBoard(), isStray, acts: (event) => this._acts(event), letGo: () => { this._held = null; }, isLost: () => this._isLost() });
  }

  protected choose(address: Address): void {
    this.doing.begin(null);
    this.board.leave();
    this.desk.choose(address);
    this._uncover();
  }

  /** To the board, or from it into the terminal whose card is outlined. When that one is the card of the terminal in front, or has it below, they are back in that. */
  protected turnBoard(): void {
    const card = this.doing.onBoard() ? this.board.outlined() : null;
    if (card !== null && card.terminal !== null && card.number !== this.desk.group()[0]?.address.number) { this.choose(card.address); return; }
    if (this.doing.onBoard()) { this.board.leave(); return; }
    this.doing.begin(null);
    this.board.open();
  }

  /** The person goes on with the terminal in front, wherever the keyboard is now. */
  protected goOn(): void {
    this.attention.toTheTerminal();
    this.desk.goOn();
  }

  protected showFiles(open: boolean): void {
    if (!open) this.attention.toTheTerminal();
    this.sizes.arrange({ open });
  }

  /** The files with something that is not saved, one after the other. */
  protected showUnsaved(): void {
    const unsaved = this.sheets.unsaved();
    this._showFile(unsaved[(unsaved.indexOf(this.sheets.front()?.path ?? '') + 1) % unsaved.length] ?? '');
  }

  /** The first message nobody sees is there again. A file that was closed meanwhile is opened for that. */
  protected showUnsent({ terminal, isBeside, file }: Unsent): void {
    if (file !== undefined) { this._showFile(file); return; }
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
    this._moves.forgetStep();
    void this.desk.ask({ kind: 'close-finished', terminal });
  }

  /** Nobody has to come for what this one is marked with. */
  protected dismiss(terminal: Address): void {
    void this.desk.ask({ kind: 'dismiss', terminal });
  }

  protected async bringBack(terminal: Address): Promise<void> {
    const { opened } = await this.desk.ask({ kind: 'bring-back', terminal });
    if (opened !== null && !this.doing.onBoard()) this.choose(opened);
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

  /** Whoever comes for something they have left there wants to go on. */
  private _showFile(file: string): void {
    this.board.leave();
    this.sheets.open(file);
    this.attention.toTheFile();
  }

  private _takeBack(): void {
    const last = this.desk.returning().at(-1);
    if (this._moves.isLast()) void this._moves.undo();
    else if (last !== undefined) void this.bringBack(last.address);
  }

  /** Whoever closes a busy one wants it to stop now. It may have become free while they were asked. */
  private _end({ address, state }: TerminalView): void {
    this._moves.forgetStep();
    void this.desk.ask({ kind: inTheMiddle(state) ? 'close' : 'let-go', terminal: address });
  }

  /** What calls the person there is in the terminal. A file that lies over it steps aside. */
  private _uncover(): void {
    if ((this.desk.chosen()?.call ?? null) !== null) this.sheets.widen(false);
  }

  /** A key is about the terminal in front. Behind the form for a new one nobody sees which one that would be. */
  private _withTheChosen(does: (terminal: Address) => void): void {
    const terminal = this.desk.chosen();
    if (terminal !== null && !this.doing.creating()) does(terminal.address);
  }

  /** Pressed again while Alt is held, the number leads on through its group. */
  private _goTo(place: number): void {
    this.doing.begin(null);
    if (this._held === place) this.desk.chooseNextAt(place);
    else this.desk.chooseAt(place);
    if (this.desk.mains()[place] !== undefined) this.board.leave();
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
    return action !== null && !this.doing.onBoard() && this._isIdle[action.kind]?.() === true ? null : action;
  }

  private _do(action: Action): void {
    if (this.doing.onBoard() && !this._aboutAll.has(action.kind)) { this._onBoard[action.kind]?.(); return; }
    // The others are about the terminal in front, or about the files beside it. Without a terminal there may be one of them.
    if (this.desk.chosen() === null && ![...(this.hasFiles() ? ['files', 'give-path', 'next-part'] : []), 'board', 'bring-back', 'new', 'settings'].includes(action.kind)) return;
    (this._deeds[action.kind] as (action: Action) => void)(action);
  }

  /** Whether the window has done something for this key. One that is held does nothing more. */
  private _acts(event: KeyboardEvent): boolean {
    const action = this._meantBy(event);
    if (action === null) this.attention.keyAt = Date.now();
    else if (!event.repeat) this._do(action);
    return action !== null;
  }

  private _isLost(): boolean {
    const isBusy = this.desk.terminals().some((one) => one.begun || one.toSend !== undefined || one.hears !== null || one.asks !== null || inTheMiddle(one.state));
    return this.connection.open() && (isBusy || this.sheets.unsaved().length > 0 || this.errands.all().some(isUnderWay) || this._remarks.isAny() || this._replies.begun().length > 0 || this._offers.isBegun() || this._draft.isAnyBegun());
  }
}
