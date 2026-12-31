import { type Address, type Agent, type Author, type Desk, type News, type Running, type Said, type Seen, type TerminalState, reasonShown } from '@gripterm/core';
import { DeskKeeper, type PlaceHears } from '../desk/desk-keeper';
import type { Following } from '../terminals/run';
import { Turns } from '../terminals/turns';
import { FORGETS, SILENT } from './silent';
import { STAND_IN } from './started';

export const PERSON: Author = { kind: 'person', at: 'here' };
export const ONE: Address = { machine: 'home', number: 1 };
export const TWO: Address = { machine: 'home', number: 2 };
const NOBODY: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 1, terminals: [] };
const FIRST: Agent = { ...STAND_IN, kind: 'first', ...SILENT };
const nothing = (): void => undefined;
const nobody = async (): Promise<null> => await Promise.resolve(null);
const look = async (): Promise<Seen> => await Promise.resolve({ rows: [], written: [], cursor: null });
/** There is no program. */
const NOWHERE: Running = { pid: 0, ask: nobody, onTitle: nothing, onFlow: nothing, onTyped: nothing };
/** A program is started a few steps later. */
const STEPS = 20;
const wait = async (): Promise<void> => { for (let step = 0; step < STEPS; step += 1) await Promise.resolve(); };

/** An agent in a terminal. The test says what it does and what stands on its screen. */
interface Played {
  readonly is: (...kinds: readonly Exclude<TerminalState['kind'], 'stopped'>[]) => void;
  /** This is drawn now, and that stands in the line. */
  readonly shows: (said: Said | null, line?: string) => void;
  readonly typed: (text: string) => void;
  /** The person is busy there now, with a key or with the mouse, or is not any more. */
  readonly uses: (isInUse: boolean) => void;
  /** They have moved something there just now. */
  readonly moved: () => void;
  readonly news: (news: News) => void;
}

interface Whole {
  readonly keeper: DeskKeeper;
  readonly saved: readonly Desk[];
  readonly agent: (number: number) => Played;
  /** What stands in the list, in the words of the core. */
  readonly list: (number: number) => string;
}

function played(hears: PlaceHears): { readonly agent: Played; readonly isInUse: () => boolean; readonly quietMs: () => number; readonly run: (program: unknown, following: Following) => void; readonly stop: () => void } {
  const screen: { said: Said | null; line: string; isInUse: boolean; movedAt: number } = { said: { kind: 'nothing' }, line: '', isInUse: false, movedAt: -Infinity };
  const watch = (): Turns => new Turns({ agent: { said: () => screen.said, line: () => screen.line, sends: SILENT.sends }, look, tell: hears.learn, asks: hears.asks });
  let turns = watch();
  const news = (what: News): void => { const now = turns.hear(what); if (now !== null) hears.learn(now); };
  return {
    run: (_program, { follow }) => { turns.stop(); turns = watch(); follow(NOWHERE, news); },
    stop: () => { turns.stop(); },
    isInUse: () => screen.isInUse,
    quietMs: () => Date.now() - screen.movedAt,
    agent: {
      news,
      is: (...kinds) => { for (const kind of kinds) news({ kind: 'state', state: kind === 'waiting' ? { kind, about: null } : { kind } }); },
      shows: (said, line = '') => { Object.assign(screen, { said, line }); turns.moved(); },
      typed: (text) => { turns.typed(text); },
      uses: (isInUse) => { screen.isInUse = isInUse; },
      moved: () => { screen.movedAt = Date.now(); },
    },
  };
}

/** The keeper of the desk with the real watcher of turns, and one terminal whose agent rests. Only the screens are made up. */
export async function wholeDesk(conversations: ConstructorParameters<typeof DeskKeeper>[1]['conversations'] = FORGETS): Promise<Whole> {
  const saved: Desk[] = [];
  const all = new Map<number, Played>();
  const keeper = new DeskKeeper(NOBODY, {
    keepWorkflows: () => null, isLost: () => false,
    agents: [FIRST], conversations, changed: nothing,
    save: (desk) => { saved.push(desk); },
    prepare: async (_agent, { firstWords = null }) => await Promise.resolve({ program: { file: 'x', args: [], folder: '/', env: {} }, ask: nobody, reads: SILENT, hasWords: firstWords !== null, hasDoor: false, works: null, launch: { args: [], env: {}, conversation: null, follow: () => nothing } }),
    cannotStart: nobody,
    place: (_size, hears, { number }) => {
      const { agent, isInUse, quietMs, run, stop } = played(hears);
      all.set(number, agent);
      return { get isInUse() { return isInUse(); }, get quietMs() { return quietMs(); }, run, close: stop, look, type: nothing, paste: nothing, resize: nothing, watch: nothing, unwatch: nothing, seen: nothing };
    },
  });
  /** Nobody hears what is played at a terminal that is not there. */
  const agent = (number: number): Played => all.get(number) ?? played({ learn: nothing, asks: nothing }).agent;
  const list = (number: number): string => {
    const terminal = keeper.desk.terminals.find(({ address }) => address.number === number);
    const words = keeper.words.find((one) => one.terminal.number === number)?.words;
    return terminal === undefined ? 'gone' : [reasonShown(terminal)?.kind ?? terminal.state.kind, ...words === undefined ? [] : [words]].join(': ');
  };
  await keeper.command(PERSON, { kind: 'open', name: '', agent: 'first', folder: '/' });
  await wait();
  agent(1).is('idle');
  return { keeper, saved, agent, list };
}
