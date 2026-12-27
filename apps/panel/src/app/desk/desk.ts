import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { type Address, type Deed, nextWaiting, sameAddress } from '@gripterm/core';
import type { DeskLetter, ProgramLetter, TerminalView } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';

const TICK_MS = 1000;
const NO_ANSWER = 'Gripterm does not answer.';

/** What the page knows about one program, and what it can ask of it. */
@Injectable()
export class Desk {
  public readonly letter = computed(() => this._letter());
  public readonly terminals = computed(() => this._letter()?.terminals ?? []);
  public readonly waiting = computed(() => this.terminals().filter(({ state }) => state.kind === 'waiting').length);
  /** The terminal in front. */
  public readonly chosen = computed(() => {
    const wanted = this._wanted();
    return this.terminals().find(({ address }) => wanted !== null && sameAddress(address, wanted)) ?? null;
  });

  private readonly _connection = inject(CONNECTION);
  private readonly _letter = signal<DeskLetter | null>(null);
  private readonly _wanted = signal<Address | null>(null);
  private readonly _heardAt = signal(0);
  private readonly _now = signal(0);
  private readonly _asked = new Map<string, (refused: string | null) => void>();

  constructor() {
    this._connection.onLetter((letter) => { this._hear(letter); });
    const clock = setInterval(() => { this._now.set(Date.now()); }, TICK_MS);
    inject(DestroyRef).onDestroy(() => { clearInterval(clock); });
    effect(() => { if (!this._connection.open()) this._giveUp(); });
  }

  public choose(address: Address): void {
    this._wanted.set(address);
  }

  public chooseAt(place: number): void {
    const terminal = this.terminals()[place];
    if (terminal !== undefined) this.choose(terminal.address);
  }

  public chooseNextWaiting(): void {
    const next = nextWaiting(this.terminals(), this._wanted());
    if (next !== null) this.choose(next);
  }

  /** Answers with the reason when it was refused, and with null when it was done. */
  public async ask(deed: Deed): Promise<string | null> {
    if (!this._connection.open()) return NO_ANSWER;
    const id = crypto.randomUUID();
    return await new Promise((resolve) => {
      this._asked.set(id, resolve);
      this._connection.send({ kind: 'command', id, deed });
    });
  }

  /** What people call this agent. */
  public titleOf(agent: string): string {
    return this._letter()?.agents.find(({ kind }) => kind === agent)?.title ?? agent;
  }

  /** How long a terminal has been doing what it does. */
  public lasted({ forMs }: TerminalView): number {
    return forMs + Math.max(0, this._now() - this._heardAt());
  }

  private _hear(letter: ProgramLetter): void {
    if (letter.kind === 'desk') this._lay(letter);
    if (letter.kind !== 'answer') return;
    if (letter.opened !== null) this.choose(letter.opened);
    this._asked.get(letter.id)?.(letter.refused);
    this._asked.delete(letter.id);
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
    this._asked.clear();
  }
}
