import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, input, output, signal } from '@angular/core';
import { type Address, type Begun, type Deed, type Spot, type Works, begunAt, sameAddress, samePath } from '@gripterm/core';
import type { EarlierView, VisitedView } from '@gripterm/protocol';
import { Board } from '../board/board';
import { isForLater } from '../board/cards';
import { Moves } from '../board/moves';
import { Desk } from '../desk/desk';
import { Sheets } from '../files/sheets';
import { Attention } from '../look/attention';
import { Doing } from '../look/doing';
import { FocusFirst } from '../look/focus-first';
import { Sizes } from '../settings/sizes';
import { Conversations } from './conversations';
import { Draft, worksOf } from './draft';
import { ModelChoice } from './model-choice';
import { Models } from './models';
import { Earlier } from './earlier';
import { VisitedFolders } from './visited-folders';
import { Keys } from '../look/this-system';

/** Windows puts a path into quotes when it copies one. */
const asCopied = (folder: string): string => folder.trim().replace(/^"(.*)"$/u, '$1');
/** It begins where a disk begins, so it is a path and not a part of a name. */
const FROM_THE_BEGINNING = /^(?:[a-z]:|[\\/~])/iu;
const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };
/** So long somebody rests who has written a path or has gone through the folders. */
const REST_MS = 150;

/** Asks for the three things a terminal needs, offers what the agent has talked about there before, and takes what it is to begin with. */
@Component({
  selector: 'g-new-terminal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Conversations, FocusFirst, Keys, ModelChoice, VisitedFolders],
  providers: [Earlier],
  template: `
    <form aria-labelledby="new" (submit)="$event.preventDefault(); start()" (keydown)="walk($event)">
      <h2 id="new">{{ draft.task() === null ? 'New terminal' : 'For later' }}</h2>
      @if (draft.stands() !== null) { <p class="at">{{ stage() }} <button type="button" class="quiet" title="It is to stand in no workflow" aria-label="Not at this stage" (click)="draft.leaveStage()">×</button></p> }
      <label for="folder">Folder</label>
      <div class="folder">
        <input id="folder" name="folder" #folder autocomplete="off" spellcheck="false" [value]="place()" (input)="write(folder.value)" (focus)="at.set('folder')">
        <button type="button" (click)="browse(folder)">Browse…</button>
      </div>
      @if (found().length > 0) { <g-visited-folders [folders]="found()" [picked]="visited()" [sought]="sought()" [active]="at() === 'folder'" (choose)="go($event)" (begin)="start()" /> }
      <fieldset>
        <legend>Agent</legend>
        @for (agent of agents(); track agent.kind) {
          <label>
            <input type="radio" name="agent" [checked]="agent.kind === picked()" [disabled]="!agent.found" (change)="draft.chooseAgent(agent.kind)">
            {{ agent.title }}
            @if (!agent.found) { <small>not on this computer</small> }
          </label>
        }
      </fieldset>
      <g-model-choice [agent]="picked()" />
      <p class="above">
        <label for="name">Name</label>
        @if (above(); as first) { <label class="under"><input type="checkbox" name="under" [checked]="draft.isUnder()" (change)="draft.isUnder.set(!draft.isUnder())"> Under {{ first.name }}</label> }
      </p>
      <input id="name" name="name" #name [gFocusFirst]="!isBegun" autocomplete="off" maxlength="60" placeholder="Empty: the agent names it, or the folder" [value]="draft.name()" (input)="call(name.value)" (focus)="at.set('name')">
      @if (earlier.all().length > 0) { <g-conversations [conversations]="fitting()" [picked]="taken()" [folder]="where()" [sought]="typed()" [active]="at() === 'name'" (choose)="draft.conversation.set($event)" (begin)="start()" /> }
      <p class="above"><label for="words">First words</label><span><kbd>Enter</kbd> start <kbd>{{ 'Shift+Enter' | keys }}</kbd> new line</span></p>
      <textarea id="words" name="words" #words [gFocusFirst]="isBegun" rows="1" placeholder="What the agent does first. Empty: it waits for you" [value]="draft.words()" (input)="draft.words.set(words.value)" (focus)="at.set('words')" (keydown.enter)="enter($event)"></textarea>
      @if (isUnsaved()) { <p role="status">This file has changes that are not saved. The agent reads what is on the disk.</p> }
      @if (picked() === null) { <p role="alert">None of these agents is on this computer. Install one and start Gripterm again.</p> }
      @if (refused() !== null) { <p role="alert">{{ refused() }}</p> }
      <footer>
        <button type="submit" class="main" [disabled]="picked() === null || pending()">Start</button>
        @if (canWait()) { <button type="button" title="A card with all this stands there, and no terminal is opened" [disabled]="picked() === null || pending()" (click)="putDown()">{{ draft.task() === null ? 'Put it on the board for later' : 'Put it back on the board' }}</button> }
        @if (canLeave()) { <button type="button" (click)="leave()">Cancel <kbd>Esc</kbd></button> }
      </footer>
    </form>
  `,
  host: { '(keydown.escape)': 'canLeave() && leave()' },
})
export class NewTerminal {
  /** There is something to go back to. */
  public readonly canLeave = input.required<boolean>();
  public readonly done = output();

  protected readonly desk = inject(Desk);
  protected readonly draft = inject(Draft);
  protected readonly earlier = inject(Earlier);
  /** The person comes back to words they have begun, or to those of a piece of work, and goes on there. */
  protected readonly isBegun = this.draft.task() !== null || this.draft.isBegun();
  /** The field where the keyboard is. The arrows go through its list. */
  protected readonly at = signal<'folder' | 'name' | 'words'>('name');
  /** The one it can stand below, as long as that is there. At a stage it can only when that is one of the same work. */
  protected readonly above = computed(() => {
    const [under, at] = [this.draft.under(), this.draft.stands()];
    const first = this.desk.terminals().find(({ address }) => under !== null && sameAddress(address, under)) ?? null;
    return at === null || first === null || this._board.find(first.address.number)?.at?.workflow === at.workflow ? first : null;
  });
  protected readonly refused = signal<string | null>(null);
  /** Asked for, and not answered yet. A folder far away may take its time. */
  protected readonly pending = signal(false);
  protected readonly agents = computed(() => this.desk.letter()?.agents ?? []);
  protected readonly picked = computed(() => {
    const here = this.agents().filter(({ found }) => found);
    return (here.find(({ kind }) => kind === this.draft.agent()) ?? here[0])?.kind ?? null;
  });
  protected readonly place = computed(() => this.draft.folder());
  /** What the person has written there to find a folder by. */
  protected readonly sought = signal('');
  protected readonly found = computed(() => (this.desk.letter()?.visited ?? []).filter(({ folder }) => folder.toLowerCase().includes(this.sought().toLowerCase())));
  /** The one of them where the terminal starts: its path is written there, or it is the first that fits a part of a name. */
  protected readonly visited = computed<VisitedView | null>(() => {
    const written = asCopied(this.place());
    const fits = this.sought() !== '' && this.sought() === written && !FROM_THE_BEGINNING.test(written);
    return this.found().find(({ folder }) => samePath(folder, written)) ?? (fits ? this.found()[0] ?? null : null);
  });
  /** The folder in which it will start. */
  protected readonly where = computed(() => this.visited()?.folder ?? asCopied(this.place()));
  /** The name, as far as it is written. */
  protected readonly typed = computed(() => this.draft.name().trim());
  protected readonly fitting = computed(() => this.earlier.all().filter(({ called, note }) => [called, note ?? ''].some((words) => words.toLowerCase().includes(this.typed().toLowerCase()))));
  /** The conversation to go on with; null for a new one, and any change above it brings that back. When the form has come back it is known before the list is. */
  protected readonly taken = computed<EarlierView | null>(() => { const chosen = this.draft.conversation(); return this.fitting().find(({ id }) => id === chosen?.id) ?? chosen; });

  /** It can lie on the board until somebody begins with it. What goes on, or works for another one, is begun already. */
  protected readonly canWait = computed(() => this.taken() === null && !this.draft.isUnder());

  /** Where it is to stand, as the board calls that. */
  protected readonly stage = computed(() => {
    const at = this.draft.stands();
    const name = this._board.stageOf({ at })?.name;
    return name === undefined ? 'Its stage is gone' : `At \u201C${name}\u201D of ${this._board.lanes().find(({ id }) => id === at?.workflow)?.workflow?.name}`;
  });

  /** The words name a file whose changes only this window knows. */
  protected readonly isUnsaved = computed(() => this.draft.files().some((file) => this.draft.words().includes(file.words) && this._sheets.unsaved().includes(file.path)));

  private readonly _board = inject(Board);
  private readonly _moves = inject(Moves);
  private readonly _models = inject(Models);
  private readonly _sheets = inject(Sheets);
  private readonly _sizes = inject(Sizes);
  private readonly _attention = inject(Attention);
  private readonly _doing = inject(Doing);
  private readonly _place = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _gone = signal(false);
  /** The piece of work as it was put down, until the person is done with it here. */
  private _was: string | null = null;

  constructor() {
    // Taken once: the agent in front may move to another folder, and the person is writing here.
    const inFront = this.desk.chosen();
    this._beginAmongThose();
    if (this.draft.task() !== null) this._was = this.draft.written();
    else this.draft.open({ agent: inFront?.agent ?? null, folder: inFront?.folder ?? this.desk.letter()?.folder ?? '', under: this.desk.group()[0]?.address ?? null, begun: this._begunBefore() });
    // The keyboard comes here when the person leaves the files beside this form, or the board that has lain over it.
    afterRenderEffect(() => {
      if (!this._attention.amongFiles() && !this._doing.onBoard() && !this._place.contains(this._place.ownerDocument.activeElement)) this._place.querySelector<HTMLElement>(this.isBegun ? 'textarea' : 'input[name=name]')?.focus();
    });
    // The person goes on writing behind the path, also when the form was there already.
    afterRenderEffect(() => {
      const file = this.draft.handed();
      if (file === null) return;
      this.draft.take(file);
      // There is only this one.
      for (const field of this._place.querySelectorAll('textarea')) {
        field.value = this.draft.words();
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this._gone.set(true);
      this._endTask();
      // The next one begins nowhere, unless this one is still to be sent.
      if (!this.draft.isBegun()) this.draft.leaveStage();
      this.desk.stopBrowsing();
    });
    effect((onCleanup) => {
      const [agent, folder] = [this.picked(), this.where()];
      this.earlier.forget();
      if (agent === null) return;
      const rest = setTimeout(() => { void this.earlier.ask(agent, folder); }, REST_MS);
      onCleanup(() => { clearTimeout(rest); });
    });
  }

  protected write(text: string): void {
    this.go(text);
    this.sought.set(asCopied(text));
  }

  protected go(folder: string): void {
    this.draft.folder.set(folder);
    this.draft.conversation.set(null);
  }

  protected call(name: string): void {
    this.draft.call(name);
    this.draft.conversation.set(null);
  }

  /** With this key somebody may also choose a letter of another alphabet, and then it does only that. */
  protected enter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) return;
    event.preventDefault();
    void this.start();
  }

  /** The arrows go through the list below the field while somebody writes there. The choice of the agent has arrows of its own. */
  protected walk(event: KeyboardEvent): void {
    const step = STEPS[event.key];
    if (step === undefined || event.altKey || event.ctrlKey || event.shiftKey || !(event.target instanceof HTMLInputElement) || event.target.type === 'radio') return;
    event.preventDefault();
    if (this.at() === 'folder') this._walkFolders(step);
    else this._walkConversations(step);
  }

  /** Pressed again it opens anew: the program closes the window of the first time, and that brings back nothing. */
  protected async browse(field: HTMLInputElement): Promise<void> {
    this.refused.set(null);
    const { folder, refused } = await this.desk.browse(asCopied(this.place()));
    if (this._gone()) return;
    this.refused.set(refused);
    if (folder === null) return;
    this.sought.set('');
    this.go(folder);
    field.focus();
  }

  protected async start(): Promise<void> {
    const [agent, taken] = [this.picked(), this.taken()];
    if (agent === null || this.pending()) return;
    this.refused.set(null);
    this.pending.set(true);
    await this.draft.whole();
    if (this.draft.waitsForModels(this._models.of(agent))) await this._models.settled(agent);
    if (this._gone()) return;
    const words = this.draft.words();
    // What is written there has found that conversation, and is not to be its new name.
    const talk = taken === null ? { name: this.typed() } : { name: '', conversation: { id: taken.id, called: taken.called } };
    const { refused, opened } = await this.desk.ask({ kind: 'open', agent, folder: this.where(), ...talk, ...this._more(words) });
    if (refused === null) this._isOver(words);
    // The person has gone on to something else, or the first terminal has taken the place of this form.
    if (this._gone()) return;
    this.pending.set(false);
    this.refused.set(refused);
    if (refused !== null) return;
    if (opened !== null) this._isThere(opened);
    this.done.emit();
  }

  /** It stands on the board with all that is written here, and waits for whoever begins with it. */
  protected async putDown(): Promise<void> {
    const [down, task, words, chosen] = [this._down(), this.draft.task(), this.draft.words(), this.draft.chosen()];
    this.refused.set(null);
    this.pending.set(true);
    const deed = this.draft.waitsForModels(this._models.of(down.agent)) ? await this._withItsWorks(down, chosen) : down;
    const { refused, isStep = false } = await this.desk.ask(deed);
    if (refused === null) this._isOver(words);
    if (refused === null) this._moves.tell(`${deed.name} is on the board for later`, isStep);
    if (this._gone()) return;
    this.pending.set(false);
    this.refused.set(refused);
    if (refused !== null) return;
    this.draft.name.set('');
    const number = task?.number ?? Math.max(...this._board.cards().filter(isForLater).map((one) => one.number));
    this._board.chosen.set(number);
    this._board.wantsKeys.set(number);
    this.done.emit();
  }

  /** What was begun for a new one is there again the next time. A piece of work stays as it was. */
  protected leave(): void {
    this._was = null;
    this.done.emit();
  }

  /** In the list of one workflow a new one comes to the first stage of it. Nobody has said that, so its agent hears nothing of it: the card offers the words. */
  private _beginAmongThose(): void {
    if (this.isBegun || this.draft.at() !== null) return;
    const { id, workflow } = this._board.lanes().find((lane) => lane.id === this.desk.workflow()) ?? {};
    const [first] = workflow?.stages ?? [];
    if (id !== undefined && first !== undefined) this.draft.beginAt({ workflow: id, stage: first.id, say: '', isUsual: true });
  }

  /** The program has it, and nobody has to write it once more. */
  private _isOver(words: string): void {
    this._was = null;
    if (this.draft.task() === null) this.draft.started(words);
  }

  /** The person has gone on to something else. What they have written about a piece of work until then is on its card. */
  private _endTask(): void {
    const [isChanged, deed] = [this._was !== null && this._was !== this.draft.written(), this._down()];
    this.draft.endTask();
    if (isChanged) void this._moves.does(deed, () => `${deed.name} is on the board for later`);
  }

  private _down(): Extract<Deed, { kind: 'put-down' }> {
    const [at, card, words, works] = [this.draft.stands(), this.draft.task(), this.draft.ownWords(), this.draft.works(this._models.of(this.picked()))];
    return {
      kind: 'put-down', name: this.typed(), agent: this.picked() ?? '', folder: this.where(), ...(works.model === null && works.effort === null ? {} : { works }), ...(words === undefined ? {} : { words }),
      ...(at === null ? {} : { at: { workflow: at.workflow, stage: at.stage } }), ...(card === null ? {} : { card }),
    };
  }

  /** They were quicker than the agent, which has not said yet what it offers. They may be somewhere else when it does. */
  private async _withItsWorks(deed: ReturnType<NewTerminal['_down']>, chosen: ReturnType<Draft['chosen']>): Promise<ReturnType<NewTerminal['_down']>> {
    await this._models.settled(deed.agent);
    const works = worksOf(this._models.of(deed.agent), chosen);
    return works.model === null && works.effort === null ? deed : { ...deed, works };
  }

  /** With whom the person has begun at this stage the last time, as long as that agent is on this computer. */
  private _begunBefore(): Begun | undefined {
    const at = this.draft.at();
    const begun = at === null ? undefined : begunAt(this._sizes.now() ?? {}, at);
    return this.agents().some(({ kind, found }) => found && kind === begun?.agent) ? begun : undefined;
  }

  /** It comes to the front, and its card has the keyboard when they are back on the board. */
  private _isThere(opened: Address): void {
    this.desk.choose(opened);
    this._board.chosen.set(opened.number);
    this._board.wantsKeys.set(opened.number);
  }

  /** What most of them do without. */
  private _more(words: string): { readonly words?: string; readonly under?: Address; readonly at?: Spot; readonly works?: Works; readonly card?: Address } {
    const above = this.draft.isUnder() ? this.above() : null;
    const works = this.draft.works(this._models.of(this.picked()));
    const [at, card] = [this.draft.stands(), this.draft.task()];
    return { ...(card === null ? {} : { card }), ...(works.model === null && works.effort === null ? {} : { works }), ...(words.trim() === '' ? {} : { words }), ...(above === null ? {} : { under: above.address }), ...(at === null ? {} : { at: { workflow: at.workflow, stage: at.stage } }) };
  }

  private _walkFolders(step: number): void {
    const [all, visited] = [this.found(), this.visited()];
    const next = visited === null ? all.at(step > 0 ? 0 : -1) : all[all.indexOf(visited) + step];
    if (next !== undefined) this.go(next.folder);
  }

  private _walkConversations(step: number): void {
    const all = [null, ...this.fitting()];
    const next = all[all.indexOf(this.taken()) + step];
    if (next !== undefined) this.draft.conversation.set(next);
  }
}
