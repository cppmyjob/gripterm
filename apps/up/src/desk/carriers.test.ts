import { type Desk, type News, type Terminal, learn, obey } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Carriers, type Given } from './carriers';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/', state: { kind: 'idle' }, since: 1, conversation: null, isDone: true, ...over });

let desk: Desk;
let carriers: Carriers;
let called: number[] = [];
let lines: string[] = [];
const hears = (number: number, news: News): void => {
  const next = learn(desk, at(number), news, Date.now());
  if (next === desk) return;
  desk = next;
  carriers.look();
};
const state = (number: number, kind: 'idle' | 'working'): void => { hears(number, { kind: 'state', state: { kind } }); };
/** Its turn is over, and that was read. */
const rests = (number: number): void => { state(number, 'idle'); hears(number, { kind: 'turn-over', how: 'words', at: Date.now() }); };
function writes(from: number, to: number | null, text: string): void {
  const outcome = obey(desk, { by: { kind: 'agent', terminal: at(from) }, deed: { kind: 'write', terminal: at(from), to, text } }, { now: Date.now(), agents: ['first'], guarded: { first: new Set() } });
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  desk = outcome.desk;
  carriers.look();
}
const over = (number: number, difference: Partial<Terminal>): void => { desk = { ...desk, terminals: desk.terminals.map((one) => (one.address.number === number ? { ...one, ...difference } : one)) }; };
const of = (number: number): Terminal => desk.terminals.find(({ address }) => address.number === number) ?? terminal(0);
const mail = (number: number): readonly string[] => (of(number).mail ?? []).map(({ text }) => text);

/** The program of an agent: it asks, and does what it is told. What it is told stands in `given`, and null when somebody else does that there. */
class Program {
  public readonly given: (Given | null)[] = [];
  private readonly _number: number;
  private readonly _first: string;
  private _gone = new AbortController();

  constructor(number: number, first = `s${number}`) {
    this._number = number;
    this._first = first;
  }

  public get last(): Given | null | undefined { return this.given.at(-1); }

  /** What came of the last order is said with the next question. */
  public asks(isDelivered: boolean | null = null, session = this._first): void {
    const last = this.given.findLast((one) => one !== null && 'order' in one);
    const done = isDelivered === null || !last || !('order' in last) ? null : { order: last.order, isDelivered };
    this._gone = new AbortController();
    void carriers.asks(at(this._number), { first: this._first, session, done }, this._gone.signal).then((given) => { this.given.push(given); });
  }
  /** Its agent has done with all tools of a reply, and goes on with the next step. */
  public hasAStep(): string | null { return carriers.hears(at(this._number), this._first); }
  /** In the middle of a question. */
  public dies(): void { this._gone.abort(); }
}
const settles = async (ms = 0): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };

beforeEach(() => {
  vi.useFakeTimers();
  [called, lines] = [[], []];
  desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 9, terminals: [terminal(1, { group: 1 }), terminal(5, { group: 1, origin: { by: 'agent', number: 1, name: 'x' } })] };
  carriers = new Carriers({ desk: () => desk, learn: (to, news) => { hears(to.number, news); }, called: (to) => { called.push(to.number); }, journal: (line) => { lines.push(line); } });
});
afterEach(() => {
  carriers.stop();
  vi.useRealTimers();
});

/** Both programs ask, and wait for something to do. */
function both(): readonly [Program, Program] {
  const all = [new Program(1), new Program(5)] as const;
  for (const one of all) one.asks();
  return all;
}

describe('a message', () => {
  it('is brought by the program of the one who has written it, and is there as soon as the other has begun a turn with it', async () => {
    const [first, other] = both();
    writes(1, 5, 'Look at this');
    await settles();
    expect([first.last, other.given, called]).toStrictEqual([{ order: 1, send: { to: 's5', text: 'Look at this\n\n(Message 1 from t1 in Gripterm. To answer call send_message of gripterm.)' } }, [], [5]]);
    first.asks(true);
    expect(mail(5)).toStrictEqual(['Look at this']);
    carriers.comes(at(5), 1);
    expect([mail(5), called]).toStrictEqual([['Look at this'], [5, 5]]);
    state(5, 'working');
    expect([mail(5), of(5).brought?.text, of(5).isCalled]).toStrictEqual([[], 'Look at this', false]);
    writes(5, null, 'It was slow');
    await settles();
    expect([other.last, lines]).toStrictEqual([{ order: 2, send: { to: 's1', text: 'It was slow\n\n(Message 2 from t5 in Gripterm. To answer call send_message of gripterm with to "t5".)' } }, ['terminal 1: its own program brings messages', 'terminal 5: its own program brings messages']]);
    // Nobody is misled by an order that is over, or by one of somebody else.
    for (const order of [1, 7]) { carriers.comes(at(1), order); carriers.misses(at(1), order); carriers.tells(at(1), { order, isDelivered: false }); }
    expect(mail(1)).toStrictEqual(['It was slow']);
  });

  it('to one at work goes with a next step of its turn, one after the other, and not before. A question from before that turn is none the less for the person', async () => {
    const [first, other] = both();
    over(5, { reason: { kind: 'asks', since: 1 } });
    state(5, 'working');
    for (const text of ['one', 'two']) writes(1, 5, text);
    await settles();
    expect([first.given, other.hasAStep(), other.hasAStep()]).toStrictEqual([[], 'message', null]);
    await settles();
    expect([first.given.length, called]).toStrictEqual([1, []]);
    first.asks(true);
    carriers.comes(at(5), 1);
    await settles();
    expect([first.given.length, mail(5), of(5).brought?.text, of(5).isCalled]).toStrictEqual([1, ['two'], 'one', false]);
    expect(other.hasAStep()).toBe('message');
    carriers.comes(at(5), 2);
    expect([mail(5), other.hasAStep(), of(5).reason?.kind]).toStrictEqual([[], null, 'asks']);
  });

  it('that comes too late for that waits for the next step, or for the end of the turn', async () => {
    const [first, other] = both();
    state(5, 'working');
    writes(1, 5, 'Look at this');
    other.hasAStep();
    carriers.misses(at(5), 1);
    await settles();
    first.asks(true);
    expect([mail(5), other.hasAStep()]).toStrictEqual([['Look at this'], 'message']);
    await settles();
    carriers.misses(at(5), 2);
    first.asks(true);
    rests(5);
    await settles(2999);
    expect(first.given.length).toBe(2);
    await settles(2);
    expect([first.given.length, of(5).isByHand ?? false]).toStrictEqual([3, false]);
    // Its program says once more that it cannot hear it. Then it stands in the line.
    carriers.misses(at(5), 3);
    expect([mail(5), of(5).isByHand, lines.at(-1)]).toStrictEqual([['Look at this'], true, 'terminal 5: what there was for it did not come through, so it is typed']);
  });

  it('that was let in after all begins the count anew, and so does another program', async () => {
    const [first] = both();
    for (const text of ['one', 'two']) {
      writes(1, 5, text);
      for (const what of ['misses', 'misses', 'comes'] as const) { await settles(3001); carriers[what](at(5), (first.last as { order: number }).order); first.asks(true); }
      state(5, 'working');
      rests(5);
    }
    expect([mail(5), of(5).isByHand ?? false]).toStrictEqual([[], false]);
  });

  it('for one that was closed meanwhile is nobody\'s business any more', async () => {
    const [first] = both();
    writes(1, 5, 'Look at this');
    await settles();
    desk = { ...desk, terminals: desk.terminals.filter(({ address }) => address.number !== 5) };
    carriers.look();
    const before = [...lines];
    first.asks(false);
    await settles(20_001);
    expect(lines).toStrictEqual(before);
  });

  it.each<[string, (first: Program) => Promise<void>]>([
    ['the other was not found', async (first) => { first.asks(false); await settles(); }],
    ['the program of the other does not say that it has come', async (first) => { first.asks(true); await settles(20_001); }],
    ['no turn has begun with it', async () => { carriers.comes(at(5), 1); await settles(10_001); }],
  ])('waits in the terminal of the other and is typed when %s', async (_when, goesWrong) => {
    const [first] = both();
    writes(1, 5, 'Look at this');
    await settles();
    await goesWrong(first);
    expect([mail(5), of(5).isByHand, lines.at(-1)?.startsWith('terminal ')]).toStrictEqual([['Look at this'], true, true]);
  });

  it('that the program of the other holds back until the person has said Yes has come, and nobody is at rest before they have said something', async () => {
    both();
    writes(1, 5, 'Look at this');
    carriers.comes(at(5), 1);
    hears(5, { kind: 'state', state: { kind: 'waiting', about: 'permission prompt' } });
    await settles(11_000);
    expect([mail(5), of(5).isCalled, of(5).isDone]).toStrictEqual([[], true, false]);
    state(5, 'idle');
    await settles(4000);
    expect([of(5).isCalled, of(5).isDone]).toStrictEqual([false, true]);
  });
});

describe('what Gripterm has to say', () => {
  it('an agent at work hears by its own program with the next step of its turn, and then it is known that it has come', async () => {
    const [, other] = both();
    state(5, 'working');
    over(5, { owed: [{ from: 7, answer: 'passed' }] });
    expect(other.hasAStep()).toBe('words');
    await settles();
    expect(other.last).toStrictEqual({ order: 1, submit: { text: 'Gripterm, not the person: terminal t7 answered: passed' } });
    other.asks();
    carriers.tells(at(5), { order: 1, isDelivered: true });
    expect([of(5).owed, other.hasAStep()]).toStrictEqual([[], null]);
  });

  it('is typed when its program has thrown it away', async () => {
    const [, other] = both();
    over(5, { owed: [{ from: 7, answer: 'passed' }] });
    carriers.look();
    await settles();
    other.asks();
    carriers.tells(at(5), { order: 1, isDelivered: false });
    expect([of(5).owed?.length, of(5).isByHand]).toStrictEqual([1, true]);
  });

  it('is to go in at any moment when it answers the person', async () => {
    const [, other] = both();
    over(5, { isDone: false, stands: { at: { workflow: 'shop', stage: 'plan' }, mayGo: true } });
    carriers.look();
    await settles();
    expect(other.last).toStrictEqual({ order: 1, submit: { text: 'Gripterm, not the person: the person lets you go on to the stage you have asked for.', isAnyway: true } });
  });
});

describe('the program of an agent', () => {
  it('is answered after a while also when there is nothing. When it does not ask again everything is typed as before', async () => {
    const [first, other] = both();
    await settles(25_001);
    expect([first.given, of(1).isReached]).toStrictEqual([[{}], true]);
    first.asks();
    await settles(3001);
    expect([of(1).isReached, of(5).isReached, other.given, lines.at(-1)]).toStrictEqual([true, false, [{}], 'terminal 5: messages are typed now']);
  });

  it('that goes away with a message in its hands has not brought it', async () => {
    const [first] = both();
    writes(1, 5, 'Look at this');
    await settles();
    expect(first.given.length).toBe(1);
    await settles(20_001);
    expect([of(1).isReached, of(5).isByHand, mail(5)]).toStrictEqual([false, true, ['Look at this']]);
  });

  it('has another conversation after a while, and nothing goes to the old one. That one which the agent itself has started leaves its own changes nothing', async () => {
    const [first, other] = both();
    carriers.leaves(at(5), 'of somebody else');
    carriers.leaves(at(9), 's9');
    await settles(101);
    expect(other.given).toStrictEqual([]);
    carriers.leaves(at(5), 's5');
    writes(1, 5, 'Look at this');
    await settles(101);
    expect([other.given, first.given]).toStrictEqual([[{}], []]);
    other.asks(null, 'new');
    await settles();
    expect(first.last).toMatchObject({ send: { to: 'new' } });
  });

  it('is the first that has asked there, as long as it asks. Another one is sent away until then, and hears nothing between two steps', async () => {
    const [first, other] = both();
    const next = new Program(5, 'the next');
    next.asks();
    writes(1, 5, 'Look at this');
    await settles();
    carriers.misses(at(5), 1);
    expect([next.given, next.hasAStep(), new Program(9).hasAStep()]).toStrictEqual([[null], null, null]);
    other.dies();
    await settles(3001);
    next.asks();
    first.asks(true);
    await settles(3001);
    expect([next.given.length, first.last]).toMatchObject([1, { send: { to: 'the next' } }]);
  });

  it('asks once at a time. Its older question is answered when it asks again, and when another program is started there', async () => {
    const [first] = both();
    first.asks();
    await settles();
    expect(first.given).toStrictEqual([null]);
    carriers.starts(at(1));
    await settles();
    expect(first.given).toStrictEqual([null, null]);
    new Program(1, 'of another program').asks();
    expect(lines).toStrictEqual(['terminal 1: its own program brings messages', 'terminal 5: its own program brings messages', 'terminal 1: its own program brings messages']);
  });

  it('that has not asked a while after its start brings nothing, and the log says so once for each start', async () => {
    carriers.starts(at(1));
    carriers.starts(at(5));
    carriers.starts(at(5));
    new Program(1).asks();
    await settles(30_001);
    expect(lines.filter((line) => line.endsWith('are typed'))).toStrictEqual(['terminal 5: messages are typed']);
  });

  it('that goes away with something for its own agent has not told it', async () => {
    const [, other] = both();
    state(5, 'working');
    over(5, { owed: [{ from: 7, answer: 'passed' }] });
    other.hasAStep();
    await settles(3001);
    expect([other.given.length, of(5).isReached, of(5).owed?.length]).toStrictEqual([1, false, 1]);
    expect(lines.slice(-2)).toStrictEqual(['terminal 5: what there was for it did not come through, so it is typed', 'terminal 5: messages are typed now']);
  });

  it('is not missed when its terminal has ended before', async () => {
    const [, other] = both();
    hears(5, { kind: 'ended', code: 0, why: null });
    other.dies();
    const before = [...lines];
    await settles(4000);
    expect([of(5).isReached, lines]).toStrictEqual([false, before]);
  });

  it('is missed also in a terminal that was closed a moment ago: it may come back, and then everything is typed', async () => {
    const [, other] = both();
    const left = of(5);
    desk = { ...desk, terminals: desk.terminals.filter((one) => one !== left), leaving: [{ terminal: left, below: [], since: 1 }] };
    other.dies();
    await settles(3001);
    expect([desk.leaving?.[0]?.terminal.isReached, lines.at(-1)]).toStrictEqual([false, 'terminal 5: messages are typed now']);
  });

  it('that has gone in the middle of its question is missed after three seconds', async () => {
    const [, other] = both();
    other.dies();
    await settles(2900);
    expect(of(5).isReached).toBe(true);
    await settles(200);
    expect([of(5).isReached, lines.at(-1)]).toStrictEqual([false, 'terminal 5: messages are typed now']);
  });

  it('of a terminal that has ended meanwhile has nothing more to bring, and after the end nobody is held', async () => {
    const [first] = both();
    writes(1, 5, 'Look at this');
    await settles();
    hears(5, { kind: 'ended', code: 0, why: null });
    first.asks(true);
    expect(of(5).state.kind).toBe('stopped');
    carriers.stop();
    await settles();
    expect(first.given).toStrictEqual([expect.objectContaining({ order: 1 }), {}]);
    carriers.look();
  });
});
