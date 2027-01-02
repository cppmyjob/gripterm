import type { Address, Agent, Author, Desk, Seen, TerminalState } from '@gripterm/core';
import type { ScreenPart, Size } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ready } from '../programs/prepare';
import { FORGETS, SILENT } from '../testing/silent';
import { DeskKeeper, type PlaceHears } from './desk-keeper';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const STOPPED: TerminalState = { kind: 'stopped', code: null, why: null };

/** A place that only writes down what is done to it. */
class PretendPlace {
  public readonly did: string[] = [];
  public readonly learn: PlaceHears['learn'];
  public readonly asks: PlaceHears['asks'];
  public readonly whose: number;
  public readonly isInUse = false;
  public readonly quietMs = Infinity;

  constructor(size: Size, { learn, asks }: PlaceHears, { number }: Address) {
    this.did.push(`born ${size.cols}x${size.rows}`);
    this.learn = learn;
    this.asks = asks;
    this.whose = number;
  }

  public run(program: { args: readonly string[] }): void { this.did.push(`run ${program.args.join(' ')}`); }
  public type(text: string): void { this.did.push(`type ${text}`); }
  public called(): void { this.did.push('called'); }
  public paste(text: string): void { this.did.push(`paste ${text}`); line = text; }
  public async look(): Promise<Seen> { return await Promise.resolve({ rows: line === null ? [] : [line], written: [], cursor: null }); }
  public resize({ cols, rows }: Size): void { this.did.push(`size ${cols}x${rows}`); }
  public watch(page: string, _send: (part: ScreenPart) => void): void { this.did.push(`watch ${page}`); }
  public unwatch(page: string): void { this.did.push(`unwatch ${page}`); }
  public seen(page: string, chars: number): void { this.did.push(`seen ${page} ${chars}`); }
  public close(): void { this.did.push('close'); }
}

const AGENT: Agent = { kind: 'first-agent', title: 'First Agent', command: 'first', launch: async () => await Promise.resolve({ refused: 'not used here' }), ...SILENT, line: ({ rows: [first = null] }) => first };
/** What stands in the line of every agent here; null when there is none. */
let line: string | null = '';

let places: PretendPlace[] = [];
let desks: Desk[] = [];
let saved: Desk[] = [];
let ready: (name: string) => Ready | { refused: string } = (name) => ({
  program: { file: 'x', args: [name], folder: '/', env: {} }, ask: async () => await Promise.resolve(null), reads: SILENT, hasWords: false, hasDoor: false, works: null, launch: { args: [], env: {}, conversation: `of ${name}`, follow: () => () => undefined },
});
const usual = ready;
let cannot: string | null = null;
/** Looking for a program takes time. A test may hold it here. */
let looking = Promise.resolve();

const emptyDesk = (...states: readonly TerminalState[]): Desk => ({
  machine: { id: 'home', name: 'Home' }, nextNumber: states.length + 1,
  terminals: states.map((state, index) => ({ address: at(index + 1), name: `task ${index + 1}`, agent: 'first-agent', folder: '/', state, since: 0, conversation: { id: `old ${index + 1}` } })),
});
const keep = (desk = emptyDesk()): DeskKeeper => new DeskKeeper(desk, {
  keepWorkflows: () => null, isLost: () => false, agents: [AGENT],
  prepare: async (_agent, { name }) => { await looking; return ready(name); },
  cannotStart: async () => await Promise.resolve(cannot),
  place: (size, hears, whose) => { const place = new PretendPlace(size, hears, whose); places.push(place); return place; },
  conversations: FORGETS,
  save: (one) => { saved.push(one); }, changed: (one) => { desks.push(one); },
});
let keeper = keep();
beforeEach(() => { places = []; desks = []; saved = []; ready = usual; cannot = null; line = ''; looking = Promise.resolve(); keeper = keep(); });
afterEach(() => { vi.useRealTimers(); });

const open = async (name = 'shop'): ReturnType<DeskKeeper['command']> => await keeper.command(HERE, { kind: 'open', name, agent: 'first-agent', folder: '/' });
const settled = async (): Promise<void> => { for (let turn = 0; turn < 10; turn += 1) await Promise.resolve(); };
const states = (desk = keeper.desk): readonly string[] => desk.terminals.map(({ state }) => state.kind);

it('what becomes known from elsewhere is remembered like the rest, and a place knows whose it is', async () => {
  await open('shop');
  await open('api');
  await settled();
  expect(places.map(({ whose }) => whose)).toStrictEqual([1, 2]);
  keeper.learn(at(2), { kind: 'works-in', folders: ['/web'] });
  expect(saved.at(-1)?.terminals.map(({ places: where }) => where?.found)).toStrictEqual([undefined, ['/web']]);
});

it('words for the line of an agent are put there when its screen allows it, and the person hears why not', async () => {
  await open();
  await settled();
  const put = async (text: string): Promise<string | null> => (await keeper.command(HERE, { kind: 'put', terminal: at(1), text, send: text === 'go on' })).refused;
  expect(await put('a.md')).toBe('The agent is only starting. Wait a moment.');
  places[0]?.learn({ kind: 'state', state: { kind: 'idle' } });
  expect([await put('a.md'), places[0]?.did.at(-1)]).toStrictEqual([null, 'paste a.md']);
  expect(await put('go on')).toBe('Something is begun in the line of the agent already. Send it or take it away in its terminal.');
  line = '';
  const sent = put('go on');
  await vi.waitFor(() => { expect(places[0]?.did.slice(-2)).toStrictEqual(['paste go on', 'type \r']); }, 40_000);
  line = null;
  expect([await sent, await put('b.md')]).toStrictEqual([null, 'The agent shows no line to write in now. Have a look at its terminal.']);
});

describe('opening a terminal', () => {
  it('puts it on the desk, starts its program and tells everybody', async () => {
    keeper.room({ cols: 100, rows: 30 });
    expect(await open()).toStrictEqual({ refused: null, opened: at(1) });
    await settled();
    expect(places[0]?.did).toStrictEqual(['born 100x30', 'run shop']);
    expect(keeper.desk.terminals[0]).toMatchObject({ name: 'shop', state: { kind: 'starting' }, conversation: { id: 'of shop' } });
    expect(desks.at(-1)).toBe(keeper.desk);
    expect(saved.at(-1)).toBe(keeper.desk);
  });

  it('what is typed before its program is there waits for this one and for no other', async () => {
    let found = (): void => undefined;
    looking = new Promise((resolve) => { found = resolve; });
    await open();
    for (const text of ['fix ', 'the tests']) await keeper.command(HERE, { kind: 'type', terminal: at(1), text });
    expect(places).toStrictEqual([]);
    found();
    await settled();
    await keeper.command(HERE, { kind: 'type', terminal: at(1), text: '!' });
    expect(places[0]?.did.slice(1)).toStrictEqual(['run shop', 'type fix ', 'type the tests', 'type !']);

    ready = () => ({ refused: 'not today' });
    await open('second');
    await keeper.command(HERE, { kind: 'type', terminal: at(2), text: 'yes' });
    await settled();
    expect(states().at(-1)).toBe('stopped');
    ready = usual;
    await keeper.command(HERE, { kind: 'restart', terminal: at(2), fresh: false });
    await settled();
    expect(places[1]?.did.slice(1)).toStrictEqual(['run second']);
  });

  it('is refused before anything appears when the program or the folder is not there', async () => {
    cannot = 'There is no folder "/".';
    expect(await open()).toStrictEqual({ refused: cannot, opened: null });
    expect(keeper.desk.terminals).toStrictEqual([]);
  });

  it('a stranger is refused before anybody looks at the folder', async () => {
    cannot = 'There is no folder "/".';
    expect(await keeper.command({ kind: 'person', at: 'away' }, { kind: 'open', name: '', agent: 'first-agent', folder: '/' })).toStrictEqual({ refused: 'Only a person at this computer can start this.', opened: null });
  });

  it('that fails all the same leaves a stopped terminal with the reason', async () => {
    ready = () => ({ refused: 'It is open somewhere else.' });
    await open();
    await settled();
    expect(keeper.desk.terminals[0]?.state).toStrictEqual({ kind: 'stopped', code: null, why: 'It is open somewhere else.' });
  });

  it('a mistake while it is being prepared stops this terminal and nothing else', async () => {
    ready = () => { throw new Error('nobody thought of this'); };
    await open();
    await settled();
    expect(keeper.desk.terminals[0]?.state).toStrictEqual({ kind: 'stopped', code: null, why: 'nobody thought of this' });
  });

  it('closed while its program was being looked for: nothing is started', async () => {
    let found = (): void => undefined;
    looking = new Promise((resolve) => { found = resolve; });
    await open();
    await keeper.command(HERE, { kind: 'close', terminal: at(1) });
    found();
    await settled();
    expect(places.flatMap(({ did }) => did).filter((what) => what.startsWith('run'))).toStrictEqual([]);
  });
});

describe('what else a person can do', () => {
  it('type, rename, close', async () => {
    await open();
    await settled();
    await keeper.command(HERE, { kind: 'type', terminal: at(1), text: 'y' });
    await keeper.command(HERE, { kind: 'rename', terminal: at(1), name: 'other' });
    expect(keeper.desk.terminals[0]?.name).toBe('other');
    await keeper.command(HERE, { kind: 'close', terminal: at(1) });
    expect(places[0]?.did.slice(2)).toStrictEqual(['type y', 'close']);
    expect(keeper.desk.terminals).toStrictEqual([]);
  });

  it('a refusal changes nothing and is told to nobody else', async () => {
    const before = desks.length;
    expect((await keeper.command(HERE, { kind: 'close', terminal: at(9) })).refused).toBe('This terminal is not here any more.');
    expect(desks).toHaveLength(before);
  });

  it('close the same one twice at once: the second time it is not there any more', async () => {
    await open();
    await settled();
    const close = { kind: 'close', terminal: at(1) } as const;
    const [first, second] = await Promise.all([keeper.command(HERE, close), keeper.command(HERE, close)]);
    expect([first.refused, second.refused]).toStrictEqual([null, 'This terminal is not here any more.']);
  });

  it('start a stopped one again in the same place', async () => {
    keeper = keep(emptyDesk(STOPPED));
    keeper.watch('page', at(1), () => undefined);
    await keeper.command(HERE, { kind: 'restart', terminal: at(1), fresh: false });
    await settled();
    expect(places).toHaveLength(1);
    expect(places[0]?.did.at(-1)).toBe('run task 1');
  });
});

describe('news', () => {
  it('change the desk, are told and remembered', async () => {
    await open();
    await settled();
    places[0]?.learn({ kind: 'state', state: { kind: 'working' } });
    expect(states()).toStrictEqual(['working']);
    expect(desks.at(-1)).toBe(keeper.desk);
  });

  it('that say nothing new are told to nobody', async () => {
    await open();
    await settled();
    places[0]?.learn({ kind: 'state', state: { kind: 'working' } });
    const before = desks.length;
    places[0]?.learn({ kind: 'state', state: { kind: 'working' } });
    expect(desks).toHaveLength(before);
  });
});

describe('pages that look', () => {
  it('a terminal gets the size of the page that shows it, before it is drawn', async () => {
    await open();
    await settled();
    keeper.room({ cols: 90, rows: 20 });
    keeper.watch('page', at(1), () => undefined);
    keeper.room({ cols: 95, rows: 25 });
    expect(places[0]?.did.slice(2)).toStrictEqual(['size 90x20', 'watch page', 'size 95x25']);
  });

  it('look away one by one, or all at once when the page is gone', async () => {
    await open('a');
    await open('b');
    await settled();
    keeper.watch('page', at(1), () => undefined);
    keeper.watch('page', at(2), () => undefined);
    keeper.seen('page', at(1), 10);
    keeper.unwatch('page', at(1));
    keeper.leave('page');
    expect(places[0]?.did).toContain('seen page 10');
    expect(places[0]?.did).toContain('unwatch page');
    expect(places[1]?.did.at(-1)).toBe('unwatch page');
  });

  it('a terminal that is not there is nothing to look at', () => {
    keeper.watch('page', at(7), () => undefined);
    keeper.seen('page', at(7), 1);
    keeper.unwatch('page', at(7));
    expect(places).toStrictEqual([]);
  });
});

describe('raising those who were running', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    keeper = keep(emptyDesk(STOPPED, STOPPED, STOPPED, STOPPED));
  });

  const ran = (): readonly string[] => places.flatMap(({ did }) => did).filter((what) => what.startsWith('run'));

  it('waits until a page has said how much room there is, and starts two at a time', async () => {
    keeper.raise([at(1), at(2), at(4)]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(ran()).toStrictEqual([]);
    keeper.room({ cols: 100, rows: 30 });
    await vi.advanceTimersByTimeAsync(10);
    expect(ran()).toStrictEqual(['run task 1', 'run task 2']);
    places[0]?.learn({ kind: 'state', state: { kind: 'waiting', about: 'a question' } });
    await vi.advanceTimersByTimeAsync(10);
    expect(ran()).toStrictEqual(['run task 1', 'run task 2', 'run task 4']);
    expect(states()).toStrictEqual(['waiting', 'starting', 'stopped', 'starting']);
  });

  it('what is typed into one whose turn has not come waits for it too', async () => {
    keeper = keep(emptyDesk(STOPPED, STOPPED, STOPPED));
    keeper.raise([at(1), at(2), at(3)]);
    keeper.room({ cols: 100, rows: 30 });
    await keeper.command(HERE, { kind: 'type', terminal: at(3), text: 'later' });
    await settled();
    places[0]?.learn({ kind: 'state', state: { kind: 'idle' } });
    await settled();
    expect(places.at(-1)?.did.slice(1)).toStrictEqual(['run task 3', 'type later']);
  });

  it('one that never says a word does not hold up the others for ever', async () => {
    keeper.room({ cols: 100, rows: 30 });
    keeper.raise([at(1), at(2), at(3)]);
    await vi.advanceTimersByTimeAsync(9000);
    expect(ran()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(ran()).toHaveLength(3);
  });

  it('those whose turn has not come are remembered as running', async () => {
    keeper.room({ cols: 100, rows: 30 });
    keeper.raise([at(1), at(2), at(3)]);
    await vi.advanceTimersByTimeAsync(10);
    expect(states()).toStrictEqual(['starting', 'starting', 'starting', 'stopped']);
  });

  it('one whose agent this program does not know says so, and one that is not there is passed over', async () => {
    const desk = emptyDesk(STOPPED);
    keeper = keep({ ...desk, terminals: desk.terminals.map((terminal) => ({ ...terminal, agent: 'forgotten-agent' })) });
    keeper.room({ cols: 100, rows: 30 });
    keeper.raise([at(9), at(1)]);
    await vi.advanceTimersByTimeAsync(10);
    expect(keeper.desk.terminals[0]?.state).toStrictEqual({ kind: 'stopped', code: null, why: 'This program does not know the agent "forgotten-agent".' });
  });

  it('one that was closed meanwhile is passed over', async () => {
    keeper.room({ cols: 100, rows: 30 });
    keeper.raise([at(1), at(2), at(3), at(4)]);
    await vi.advanceTimersByTimeAsync(10);
    await keeper.command(HERE, { kind: 'close', terminal: at(3) });
    places[0]?.learn({ kind: 'state', state: { kind: 'idle' } });
    await vi.advanceTimersByTimeAsync(10);
    expect(ran()).toStrictEqual(['run task 1', 'run task 2', 'run task 4']);
  });
});

describe('the end', () => {
  it('remembers who was running, then stops them, and what they say on their way out is not written', async () => {
    await open();
    await settled();
    const before = saved.length;
    keeper.close();
    keeper.close();
    places[0]?.learn({ kind: 'ended', code: 0, why: null });
    expect(places[0]?.did.at(-1)).toBe('close');
    expect(saved).toHaveLength(before + 1);
    expect(states(saved.at(-1))).toStrictEqual(['starting']);
  });

  it('nothing can be started any more', async () => {
    keeper.close();
    expect((await open()).refused).toBe('Gripterm is closing.');
  });
});
