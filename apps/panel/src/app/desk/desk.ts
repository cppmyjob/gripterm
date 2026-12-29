import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { type Address, type Deed, nextWaiting, sameAddress, stepFrom } from '@gripterm/core';
import type { AgentView, DeskLetter, FolderChoice, ProgramLetter, TerminalView } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';

const TICK_MS = 1000;

/** `refused` is the reason, or null when it was done. */
type Answer = Pick<Extract<ProgramLetter, { kind: 'answer' }>, 'opened' | 'refused'>;
const NOBODY_THERE = 'Gripterm does not answer.';
const NO_ANSWER: Answer = { refused: NOBODY_THERE, opened: null };
const NO_CHOICE: FolderChoice = { refused: NOBODY_THERE, folder: null };

/** What the page knows about one program, and what it can ask of it. */
@Injectable()
export class Desk {
  public readonly letter = computed(() => this._letter());
  public readonly terminals = computed(() => this._letter()?.terminals ?? []);
  /** Closed a moment ago, the last one at the end. */
  public readonly leaving = computed(() => this._letter()?.leaving ?? []);
  public readonly waiting = computed(() => this.terminals().filter(({ state }) => state.kind === 'waiting').length);
  /** The terminal in front. */
  public readonly chosen = computed(() => {
    const wanted = this._wanted();
    return this.terminals().find(({ address }) => wanted !== null && sameAddress(address, wanted)) ?? null;
  });

  /** Grows with every choice of the person, also when that terminal is in front already: they want to talk to it now. */
  public readonly choices = computed(() => this._choices());

  private readonly _connection = inject(CONNECTION);
  private readonly _letter = signal<DeskLetter | null>(null);
  private readonly _wanted = signal<Address | null>(null);
  private readonly _choices = signal(0);
  private readonly _heardAt = signal(0);
  private readonly _now = signal(0);
  private readonly _asked = new Map<string, (answer: Answer) => void>();
  private readonly _browsing = new Map<string, (choice: FolderChoice) => void>();

  constructor() {
    this._connection.onLetter((letter) => { this._hear(letter); });
    const clock = setInterval(() => { this._now.set(Date.now()); }, TICK_MS);
    inject(DestroyRef).onDestroy(() => { clearInterval(clock); });
    effect(() => { if (!this._connection.open()) this._giveUp(); });
  }

  public choose(address: Address): void {
    this._wanted.set(address);
    this._choices.update((times) => times + 1);
  }

  public chooseAt(place: number): void {
    const terminal = this.terminals()[place];
    if (terminal !== undefined) this.choose(terminal.address);
  }

  public chooseNextWaiting(): void {
    const next = nextWaiting(this.terminals(), this._wanted());
    if (next !== null) this.choose(next);
  }

  /** The terminal in front goes a step up or down the list. */
  public step(way: 'down' | 'up'): void {
    const terminal = this.chosen()?.address;
    const step = terminal === undefined ? null : stepFrom(this.terminals(), terminal, way);
    if (terminal !== undefined && step !== null) void this.ask({ kind: 'move', terminal, ...step });
  }

  public async ask(deed: Deed): Promise<Answer> {
    if (!this._connection.open()) return NO_ANSWER;
    const id = crypto.randomUUID();
    return await new Promise((resolve) => {
      this._asked.set(id, resolve);
      this._connection.send({ kind: 'command', id, deed });
    });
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

  /** How long a terminal has been doing what it does. */
  public lasted({ forMs }: TerminalView): number {
    return forMs + Math.max(0, this._now() - this._heardAt());
  }

  private _hear(letter: ProgramLetter): void {
    if (letter.kind === 'desk') this._lay(letter);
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
    const before = this.terminals().findIndex((terminal) => terminal === this.chosen());
    this._heardAt.set(Date.now());
    this._now.set(Date.now());
    this._letter.set(letter);
    if (this.chosen() !== null) return;
    // It was closed, or this is the first letter: its neighbour comes to the front.
    this._wanted.set((letter.terminals[Math.max(0, before)] ?? letter.terminals.at(-1))?.address ?? null);
  }

  private _giveUp(): void {
    for (const answer of this._asked.values()) answer(NO_ANSWER);
    for (const choose of this._browsing.values()) choose(NO_CHOICE);
    this._asked.clear();
    this._browsing.clear();
  }
}
