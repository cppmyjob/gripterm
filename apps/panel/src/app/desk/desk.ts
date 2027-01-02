import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { type Address, type Deed, LEAVES_AFTER_MS, groupOf, keyOf, mainsOf, needsThePerson, reasonShown, sameAddress, stepFrom } from '@gripterm/core';
import type { AgentView, DeskLetter, FolderChoice, LeavingView, ProgramLetter, TerminalView } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { system } from '../look/this-system';
import { Shown, besides } from './shown';

const TICK_MS = 1000;
/** What the key sends when nothing is held with it. */
const ENTER = '\r';
/** So long somebody takes to see that another terminal is in front. */
const SLIPS_FOR_MS = 700;

/** `refused` is the reason, or null when it was done. */
export type Answer = Pick<Extract<ProgramLetter, { kind: 'answer' }>, 'isStep' | 'opened' | 'refused'>;
const NOBODY_THERE = 'Gripterm does not answer.';
const NO_ANSWER: Answer = { refused: NOBODY_THERE, opened: null };
const NO_CHOICE: FolderChoice = { refused: NOBODY_THERE, folder: null };

/** What the page knows about one program, and what it can ask of it. */
@Injectable()
export class Desk {
  public readonly letter = computed(() => this._letter());
  public readonly terminals = computed(() => this._letter()?.terminals ?? []);
  /** Whoever has a number in the list: those who stand alone, and the first of each group. */
  public readonly mains = computed(() => mainsOf(this.terminals()));
  /** Closed a moment ago, the last one at the end. */
  public readonly leaving = computed(() => this._letter()?.leaving ?? []);
  /** Those of them that can be had back. */
  public readonly returning = computed(() => this.leaving().filter(({ isOver }) => isOver !== true));
  /** So many wait for the person, or have asked them something in plain words. */
  public readonly waiting = computed(() => this.terminals().filter((terminal) => needsThePerson(terminal)).length);
  /** What the agents have asked or said last, by the terminal, as far as it belongs to what stands in the list now. */
  public readonly words = computed(() => this._words());
  /** The terminal in front. */
  public readonly chosen = computed(() => {
    const wanted = this._wanted();
    return this.terminals().find(({ address }) => wanted !== null && sameAddress(address, wanted)) ?? null;
  });

  /** The workflow whose terminals alone stand in the list, null when it is those in none, and undefined when it is everybody. */
  public readonly workflow = computed(() => this._shown.of(this.terminals(), this.chosen()));
  /** Who stands in the list. The one in front always does. */
  public readonly shown = computed(() => this._shown.among(this.terminals(), this.chosen()));
  /** Everybody in the group of the one in front, from the top. */
  public readonly group = computed(() => { const terminal = this.chosen(); return terminal === null ? [] : groupOf(this.terminals(), terminal); });
  /** Those of them who have done their work and can be closed. */
  public readonly finished = computed(() => this.group().filter(({ canGo }) => canGo));

  /** The person can say of the terminal in front that nobody has to come for what the window has concluded. What they have only not seen goes by itself. */
  public readonly canDismiss = computed(() => { const terminal = this.chosen(); const why = terminal === null ? null : reasonShown(terminal); return why !== null && !['ready', 'unseen', 'writes-on'].includes(why.kind); });
  /** By the clock of this page, once a second: what time it is, and how long ago the program has said all this. */
  public readonly clock = computed(() => ({ now: this._now(), passed: Math.max(0, this._now() - this._heardAt()) }));

  /** Grows with every choice of the person, also when that terminal is in front already: they want to talk to it now. */
  public readonly choices = computed(() => this._choices());
  /** Grows whenever they go on with the terminal in front, from somewhere else in the window. Nobody has chosen anything then. */
  public readonly returns = computed(() => this._returns());

  private readonly _shown = inject(Shown);
  private readonly _connection = inject(CONNECTION);
  private readonly _letter = signal<DeskLetter | null>(null);
  private readonly _words = signal<ReadonlyMap<string, string>>(new Map());
  private readonly _wanted = signal<Address | null>(null);
  private readonly _choices = signal(0);
  private readonly _returns = signal(0);
  private readonly _heardAt = signal(0);
  private readonly _now = signal(0);
  private _sent = 0;
  /** The one the person has closed the last. */
  private _closed: string | null = null;
  private _slippedAt = -Infinity;
  private readonly _asked = new Map<string, (answer: Answer) => void>();
  private readonly _browsing = new Map<string, (choice: FolderChoice) => void>();

  constructor() {
    this._connection.onLetter((letter) => { this._hear(letter); });
    const clock = setInterval(() => { this._now.set(Date.now()); }, TICK_MS);
    inject(DestroyRef).onDestroy(() => { clearInterval(clock); });
    effect(() => { if (!this._connection.open()) this._giveUp(); });
  }

  /** The terminal in front has closed by itself a moment ago. What is pressed now was meant for that. */
  public get hasSlipped(): boolean {
    return Date.now() - this._slippedAt < SLIPS_FOR_MS;
  }

  /** So many messages the person has sent since they have come to the terminal in front. */
  public get sent(): number {
    return this._sent;
  }

  /** When this one was closed, by the clock of this page. */
  public closedAt({ leftMs }: LeavingView): number {
    return this._heardAt() + leftMs - LEAVES_AFTER_MS;
  }

  public choose(address: Address): void {
    this._sent = 0;
    this._wanted.set(address);
    this._choices.update((times) => times + 1);
  }

  /** The terminal in front takes the keyboard. */
  public goOn(): void {
    this._returns.update((times) => times + 1);
  }

  public chooseAt(place: number): void {
    const terminal = this.mains()[place];
    if (terminal !== undefined) this.choose(terminal.address);
  }

  /** The one after the one in front in the group with this number, round and round. */
  public chooseNextAt(place: number): void {
    const main = this.mains()[place];
    const group = main === undefined ? [] : groupOf(this.terminals(), main);
    const next = group[(group.findIndex((one) => one === this.chosen()) + 1) % group.length];
    if (next !== undefined) this.choose(next.address);
  }

  /** In which workflow this one is, or the one it stands below; null for none. */
  public workflowOf(terminal: TerminalView): string | null {
    return this._shown.workflowOf(this.terminals(), terminal);
  }

  /** The terminal in front goes a step up or down among those who stand in the list now. */
  public step(way: 'down' | 'up'): void {
    const terminal = this.chosen()?.address;
    const step = terminal === undefined ? null : stepFrom(this.terminals(), terminal, way, this.shown());
    if (terminal !== undefined && step !== null) void this.ask({ kind: 'move', terminal, ...step });
  }

  public async ask(deed: Deed): Promise<Answer> {
    if (!this._connection.open()) return NO_ANSWER;
    if (deed.kind === 'close' || deed.kind === 'let-go') this._closed = keyOf(deed.terminal);
    const id = crypto.randomUUID();
    const visit = this._isMessage(deed) ? this._choices() : null;
    const answer = await new Promise<Answer>((resolve) => {
      this._asked.set(id, resolve);
      this._connection.send({ kind: 'command', id, deed });
    });
    if (answer.refused === null && visit === this._choices()) this._sent += 1;
    return answer;
  }

  /** Lets the person choose a folder in a window of the system, on the computer of the program. */
  public async browse(folder: string): Promise<FolderChoice> {
    if (!this._connection.open()) return NO_CHOICE;
    const id = crypto.randomUUID();
    return await new Promise((resolve) => {
      this._browsing.set(id, resolve);
      this._connection.send({ kind: 'browse', id, folder });
    });
  }

  /** Closes that window, when there is one: nobody is there any more to hear what is chosen. */
  public stopBrowsing(): void {
    if (this._browsing.size > 0) this._connection.send({ kind: 'unbrowse' });
  }

  /** This agent: what people call it, and its mark when it has one. */
  public agentOf(agent: string): Pick<AgentView, 'mark' | 'title'> {
    return this._letter()?.agents.find(({ kind }) => kind === agent) ?? { title: agent };
  }

  /** When something began that has lasted so long, by the clock of this page. */
  public began({ forMs }: { readonly forMs: number }): number {
    return this._heardAt() - forMs;
  }

  /** Enter at a question only chooses an answer. */
  private _isMessage(deed: Deed): boolean {
    return deed.kind === 'put' ? deed.send : deed.kind === 'send-words-now' || (deed.kind === 'type' && deed.text === ENTER && this.chosen()?.state.kind !== 'waiting');
  }

  private _hear(letter: ProgramLetter): void {
    // It comes before the first desk, and then the person goes on where they have been the last time.
    if (letter.kind === 'settings') this._wanted.update((wanted) => wanted ?? letter.settings.inFront ?? null);
    if (letter.kind === 'desk') this._lay(letter);
    if (letter.kind === 'words') this._words.set(new Map(letter.words.map(({ terminal, words }) => [keyOf(terminal), words])));
    if (letter.kind === 'answer') {
      this._asked.get(letter.id)?.(letter);
      this._asked.delete(letter.id);
    }
    if (letter.kind === 'browsed') {
      this._browsing.get(letter.id)?.(letter);
      this._browsing.delete(letter.id);
    }
  }

  private _lay(letter: DeskLetter): void {
    const [gone, shown, all] = [this.chosen(), this.shown(), this.terminals()];
    this._heardAt.set(Date.now());
    this._now.set(Date.now());
    system.set(letter.system);
    this._letter.set(letter);
    if (this.chosen() !== null) return;
    // It was closed, or this is the first letter: its neighbour comes to the front, and one from the same list as long as there is any.
    const next = this._homeOf(gone, letter) ?? besides(shown, gone, letter.terminals) ?? besides(all, gone, letter.terminals) ?? letter.terminals[0];
    this._wanted.set(next?.address ?? null);
  }

  /** Whoever has watched one that closes by itself waits for what comes of it, and that comes to the one that has opened it. */
  private _homeOf(gone: TerminalView | null, { terminals }: DeskLetter): TerminalView | undefined {
    if (gone === null || gone.closes === null) return undefined;
    if (keyOf(gone.address) !== this._closed) this._slippedAt = Date.now();
    return terminals.find(({ address }) => address.number === gone.opener);
  }

  private _giveUp(): void {
    for (const answer of this._asked.values()) answer(NO_ANSWER);
    for (const choose of this._browsing.values()) choose(NO_CHOICE);
    this._asked.clear();
    this._browsing.clear();
  }
}
