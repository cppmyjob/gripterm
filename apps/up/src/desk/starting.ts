import { type Address, type Agent, type News, type NotNow, type Terminal, type TerminalState, keyOf } from '@gripterm/core';
import type { Ready } from '../programs/prepare';
import type { Place } from '../terminals/place';
import { StartQueue } from './start-queue';

/** Before it is there an agent may ask something, whether it may work in this folder for example. What nobody can read is no proof either. */
const NOT_THERE_YET: ReadonlySet<TerminalState['kind']> = new Set(['starting', 'unclear', 'waiting']);
/** With its first words an agent has begun a turn by then, or they were none that begin one. */
const BEGINS_WITHIN_MS = 10_000;

interface World {
  readonly find: (terminal: Address) => Terminal | undefined;
  readonly agent: (kind: string) => Agent | undefined;
  /** `hasDoor` says that the agent may hear where Gripterm is. */
  readonly prepare: (agent: Agent, terminal: Terminal, hasDoor: boolean) => Promise<NotNow | Ready>;
  readonly stage: (terminal: Address) => Pick<Place, 'look' | 'run' | 'type'>;
  readonly learn: (terminal: Address, news: News) => void;
}

/** Starts the programs of the terminals, and looks after each until its agent is there. */
export class Starting {
  private readonly _world: World;
  /** What was typed into those whose program is not there yet. It gets it with its first breath, as in any terminal. */
  private readonly _early = new Map<string, readonly string[]>();
  /** Whose programs were started with the words they are to begin with. They have them when they are there. */
  private readonly _given = new Set<string>();
  /** Whose programs were told where Gripterm is and have not come up yet, and which kinds of agents may not hear of it on this computer. */
  private readonly _hasDoor = new Set<string>();
  private readonly _forbidden = new Set<string>();
  private readonly _queue = new StartQueue((address) => {
    const terminal = this._world.find(address);
    if (terminal !== undefined) void this.start(terminal);
    return terminal !== undefined;
  });
  private _isOver = false;

  constructor(world: World) {
    this._world = world;
  }

  /** It waits for its turn among others. */
  public later(terminal: Address): void {
    this._early.set(keyOf(terminal), []);
    this._queue.push(terminal);
  }

  public next(): void {
    this._queue.next();
  }

  /** It is known now how big they have to be. */
  public open(): void {
    this._queue.open();
  }

  /** Nobody is started any more. */
  public stop(): void {
    this._isOver = true;
    this._queue.stop();
  }

  /** It was stopped. */
  public forget(terminal: Address): void {
    this._early.delete(keyOf(terminal));
    this._queue.started(keyOf(terminal));
  }

  /** Keeps what is typed there as long as its program is not there. Tells whether it does. */
  public keeps(terminal: Address, text: string): boolean {
    const early = this._early.get(keyOf(terminal));
    if (early !== undefined) this._early.set(keyOf(terminal), [...early, text]);
    return early !== undefined;
  }

  public async start(terminal: Terminal): Promise<void> {
    const { address } = terminal;
    const key = keyOf(address);
    if (!this._early.has(key)) this._early.set(key, []);
    const ready = await this._prepare(terminal).catch((error: unknown): NotNow => ({ refused: error instanceof Error ? error.message : String(error) }));
    const early = this._early.get(key) ?? [];
    this._early.delete(key);
    if (this._isOver || this._world.find(address) === undefined) return;
    if ('refused' in ready) { this._world.learn(address, { kind: 'ended', code: null, why: ready.refused }); return; }
    this._isReady(address, ready);
    this._run(terminal, ready);
    for (const text of early) this._world.stage(address).type(text);
  }

  /** The next one in the queue can start, and this one gets what was kept for it as soon as it is there. */
  public hears(address: Address, news: News): void {
    if (this._world.find(address)?.state.kind !== 'starting') this._queue.started(keyOf(address));
    if (news.kind === 'state' && !NOT_THERE_YET.has(news.state.kind)) this._arrives(address);
  }

  /** An administrator may let no agent hear of another door. Then its program ends at once and says so, and it is started without that, as long as this window is open. */
  public async ends(address: Address, news: News): Promise<void> {
    const terminal = this._world.find(address);
    const agent = terminal !== undefined && this._hasDoor.has(keyOf(address)) ? this._world.agent(terminal.agent) : undefined;
    const isForbidden = agent?.door?.isForbidden?.(await this._world.stage(address).look()) ?? false;
    if (terminal === undefined || !isForbidden) { this._world.learn(address, news); return; }
    this._forbidden.add(terminal.agent);
    await this.start(terminal);
  }

  private _run({ address, firstWords }: Terminal, { program, launch: { follow }, ask, reads, hasWords, hasDoor }: Ready): void {
    const key = keyOf(address);
    if (hasWords) this._given.add(key);
    if (hasDoor) this._hasDoor.add(key);
    else this._hasDoor.delete(key);
    this._world.stage(address).run(program, { follow, ask, reads, ...(hasWords ? { words: firstWords ?? '' } : {}) });
  }

  /** What is known of it before its agent has said a word. */
  private _isReady(address: Address, { launch: { conversation }, works }: Ready): void {
    if (conversation !== null) this._world.learn(address, { kind: 'conversation', id: conversation });
    if (works !== null) this._world.learn(address, { kind: 'started-with', works });
  }

  private async _prepare(terminal: Terminal): Promise<NotNow | Ready> {
    const agent = this._world.agent(terminal.agent);
    // The list may come from a newer program.
    return agent === undefined ? { refused: `This program does not know the agent "${terminal.agent}".` } : await this._world.prepare(agent, terminal, !this._forbidden.has(agent.kind));
  }

  /** The agent is there: it has what it was started with, and nobody has forbidden it anything. */
  private _arrives(address: Address): void {
    this._hasDoor.delete(keyOf(address));
    if (!this._given.delete(keyOf(address))) return;
    this._world.learn(address, { kind: 'words-taken' });
    setTimeout(() => { this._world.learn(address, { kind: 'no-turn' }); }, BEGINS_WITHIN_MS).unref();
  }
}
