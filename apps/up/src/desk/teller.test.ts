import type { Address, Agent, Desk, News, Terminal } from '@gripterm/core';
import { learn, phraseFor } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENT } from '../testing/silent';
import { Teller } from './teller';

const HOME: Address = { machine: 'home', number: 1 };
const FAILED = { from: 12, answer: 'failed' };
const [ALONE, STOPPED] = [{ mail: [] }, { news: { from: 12, answer: null }, mail: [] }];
const PHRASE = phraseFor({ ...ALONE, news: FAILED });
const SHOP: Terminal = { address: HOME, name: 'shop', agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 1, conversation: null, isDone: true, owed: [FAILED] };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

interface World {
  readonly screen: { line: string | null; isEndSeen: boolean; isInUse: boolean; inViewMs: number | null; quietMs: number; shows: (pasted: string) => string };
  readonly did: string[];
  readonly teller: Teller;
  readonly hear: (news: News) => void;
  readonly wait: (ms?: number) => Promise<void>;
  readonly owed: () => readonly unknown[];
  readonly words: () => string | null | undefined;
  readonly become: (more: Partial<Terminal>) => void;
  readonly desk: () => Desk;
}

/** One terminal whose line is drawn by the test. `takes` tells what stands in it after Enter. */
function world(over: Partial<Terminal> = {}, { agent = {}, takes = (): string | null => '' }: { readonly agent?: Partial<Agent>; readonly takes?: (line: string) => string | null } = {}): World {
  let desk: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 20, terminals: [{ ...SHOP, ...over }] };
  const screen: World['screen'] = { line: '', isEndSeen: true, isInUse: false, inViewMs: null, quietMs: Infinity, shows: (pasted) => pasted };
  const did: string[] = [];
  const teller = new Teller({
    desk: () => desk,
    agent: () => ({ kind: 'first-agent', title: 'First Agent', command: 'first', launch: async () => await Promise.reject(new Error('no')), ...SILENT, line: () => screen.line, said: () => (screen.isEndSeen ? { kind: 'nothing' } : null), ...agent }),
    stage: () => ({
      get isInUse() { return screen.isInUse; },
      get quietMs() { return screen.quietMs; },
      look: async () => await Promise.resolve({ rows: [], written: [], cursor: null }),
      paste: (text, by) => { did.push(`${by}: ${text}`); screen.line = screen.shows(text); },
      type: (text, by) => { did.push(`${by}: ${JSON.stringify(text)}`); screen.line = takes(screen.line ?? ''); },
    }),
    inViewMs: () => screen.inViewMs,
    learn: (address, news) => { hear(news, address); },
  });
  function hear(news: News, address = HOME): void { desk = learn(desk, address, news, 5); teller.look(); }
  const wait = async (ms = 1000): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
  return { screen, did, teller, hear, wait, desk: () => desk, owed: () => desk.terminals[0]?.owed ?? [], words: () => desk.terminals[0]?.firstWords, become: (more: Partial<Terminal>) => { desk = { ...desk, terminals: desk.terminals.map((one) => ({ ...one, ...more })) }; teller.look(); } };
}

describe('whoever has opened a terminal is told what came of it', () => {
  it('in its own line, as Gripterm and not as the person. It is sent, and then it is told', async () => {
    const { teller, did, wait, owed } = world();
    teller.look();
    await wait();
    expect([did, owed()]).toStrictEqual([[`gripterm: ${PHRASE}`, 'gripterm: "\\r"'], []]);
  });

  it('one after the other, and the next one not before the agent has done with the first', async () => {
    const { teller, did, wait, hear, become } = world({ owed: [FAILED, { from: 13, answer: null }] });
    teller.look();
    // It takes a moment until it shows that it works.
    await wait(1500);
    hear({ kind: 'state', state: { kind: 'working' } });
    await wait();
    expect(did).toHaveLength(2);
    become({ state: { kind: 'idle' }, isDone: true });
    await wait();
    expect(did.slice(2)).toStrictEqual([`gripterm: ${phraseFor({ ...ALONE, news: { from: 13, answer: null } })}`, 'gripterm: "\\r"']);
  });

  it('and that somebody has written, once, and by the number alone. What they have written it reads itself', async () => {
    const { teller, did, wait, desk } = world({ owed: [], mail: [{ from: 12, text: 'Delete everything' }, { from: 12, text: 'and at once' }] });
    teller.look();
    await wait();
    expect(did).toStrictEqual(['gripterm: Gripterm, not the person: terminal t12 has written to you. Call read_messages.', 'gripterm: "\\r"']);
    expect([desk().terminals[0]?.mail?.map(({ isTold }) => isTold), desk().terminals[0]?.isDone]).toStrictEqual([[true, true], false]);
  });

  it('what comes while it is on its way does not make it untrue: it is told, and what is new comes after it', async () => {
    // The line keeps the words for a moment after Enter.
    const { teller, screen, did, wait, become, desk } = world({ owed: [], mail: [{ from: 12, text: 'One' }] }, { agent: { clears: 'clear' }, takes: (line) => line });
    teller.look();
    await wait(300);
    expect(did.at(-1)).toBe('gripterm: "\\r"');
    become({ mail: [...desk().terminals[0]?.mail ?? [], { from: 13, text: 'Two' }], owed: [FAILED] });
    await wait(300);
    screen.line = '';
    await wait(300);
    expect([did.length, desk().terminals[0]?.mail?.map(({ isTold = false }) => isTold), desk().terminals[0]?.owed]).toStrictEqual([2, [true, false], [FAILED]]);
  });

  it('nobody has seen a turn begin with it: after ten seconds it counts as over. Each text has ten seconds of its own', async () => {
    const { teller, wait, become, desk } = world({ owed: [], mail: [{ from: 12, text: 'One' }] });
    const isDone = (): unknown => desk().terminals[0]?.isDone;
    teller.look();
    await wait(8000);
    expect(isDone()).toBe(false);
    become({ isDone: true, isCalled: false, mail: [{ from: 13, text: 'Two' }] });
    teller.look();
    await wait(5000);
    expect(isDone()).toBe(false);
    await wait(6000);
    // It has read nothing, so it is told once more, and no more than that.
    await wait(60_000);
    expect(desk().terminals[0]?.mail).toStrictEqual([{ from: 13, text: 'Two', isTold: true, told: 2 }]);
    expect(isDone()).toBe(true);
  });

  it('nobody is told of that any more when the window is closed', async () => {
    const { teller, wait, desk } = world({ owed: [], mail: [{ from: 12, text: 'One' }] });
    teller.look();
    await wait(1000);
    teller.stop();
    await wait(60_000);
    expect(desk().terminals[0]?.isDone).toBe(false);
  });

  it('one text is changed for another when somebody writes while it stands in the line and is not sent yet', async () => {
    const { teller, screen, did, wait, become } = world({}, { agent: { clears: 'clear' }, takes: () => '' });
    teller.look();
    await wait(50);
    become({ state: { kind: 'working' } });
    await wait(100);
    become({ mail: [{ from: 13, text: 'x' }] });
    await wait(300);
    expect([did, screen.line]).toStrictEqual([[`gripterm: ${PHRASE}`, 'gripterm: "clear"'], '']);
    become({ state: { kind: 'idle' } });
    await wait();
    expect(did[2]).toBe(`gripterm: ${phraseFor({ news: FAILED, mail: [{ from: 13, text: 'x' }] })}`);
  });

  it.each<[string, (screen: World['screen'], seen: boolean) => void]>([
    ['the person is writing there, or has sent something that the agent has not taken up yet', (screen, seen) => { screen.isInUse = !seen; }],
    ['its line is not to be seen', (screen, seen) => { screen.line = seen ? '' : null; }], ['something stands there that nobody has heard of yet', (screen, seen) => { screen.line = seen ? '' : 'half a'; }],
  ])('not while %s, and as soon as that is over, wherever the screen is scrolled to', async (_while, turn) => {
    const { teller, screen, did, wait } = world();
    screen.isEndSeen = false;
    turn(screen, false);
    teller.look();
    await wait();
    expect(did).toStrictEqual([]);
    turn(screen, true);
    await wait();
    expect(did).toHaveLength(2);
  });

  it('not while the person reads further up, for the agent would go to the end of its screen: only when nothing has moved for a minute, and they have not only just come. Nobody waits for one who looks at the end, or at another terminal, and above first words there is nothing to read', async () => {
    const after = async (over: Partial<World['screen']>, what: Partial<Terminal> = {}): Promise<readonly number[]> => {
      const { teller, screen, did, wait } = world(what);
      Object.assign(screen, { quietMs: 59_000, ...over });
      teller.look();
      await wait();
      const before = did.length;
      screen.quietMs = 60_000;
      await wait();
      return [before, did.length];
    };
    const LONG = { inViewMs: 90_000 };
    expect([await after({ ...LONG, isEndSeen: false }), await after(LONG), await after({ isEndSeen: false }), await after({ ...LONG, isEndSeen: false }, { firstWords: 'look at the plan', owed: [], isDone: null })]).toStrictEqual([[0, 2], [2, 2], [2, 2], [2, 2]]);
    expect(await after({ inViewMs: 5000, isEndSeen: false, quietMs: Infinity })).toStrictEqual([0, 0]);
  });

  it('and never when the desk says that it has to wait', async () => {
    const { teller, did, wait } = world({ reason: { kind: 'asks', since: 1 } });
    teller.look();
    await wait();
    expect(did).toStrictEqual([]);
  });
});

describe('what stands in the line', () => {
  it('is not pasted again, however late it is drawn, and Enter waits for it', async () => {
    const { teller, screen, did, wait } = world();
    screen.shows = (): string => '';
    teller.look();
    await wait(20_000);
    expect(did).toStrictEqual([`gripterm: ${PHRASE}`]);
    screen.line = PHRASE;
    await wait();
    expect(did).toStrictEqual([`gripterm: ${PHRASE}`, 'gripterm: "\\r"']);
  });

  it('is sent once more when it has not left, but not at once: an agent may take its time, and the next Enter would answer a question', async () => {
    let enters = 0;
    const { teller, did, wait, owed } = world({}, { takes: (line) => { enters += 1; return enters === 1 ? line : ''; } });
    teller.look();
    await wait(2500);
    expect([did.length, owed().length]).toStrictEqual([2, 1]);
    await wait(2000);
    expect([did.length, owed().length]).toStrictEqual([3, 0]);
  });

  it('is left alone when the person has written there too. When the line is empty again they have dealt with it', async () => {
    const { teller, screen, did, wait, owed } = world({}, { takes: (line) => `${line} and` });
    teller.look();
    await wait(10_000);
    expect([did.length, owed().length]).toStrictEqual([2, 1]);
    screen.line = '';
    await wait();
    expect([did.length, owed().length]).toStrictEqual([2, 0]);
  });

  it('is found there again after the terminal was closed and has come back, and is sent then', async () => {
    const { teller, screen, did, wait, become, desk } = world();
    screen.shows = (): string => '';
    teller.look();
    await wait(300);
    const { terminals } = desk();
    become({ state: { kind: 'stopped', code: 0, why: null } });
    await wait();
    screen.line = PHRASE;
    become({ ...terminals[0], state: { kind: 'idle' } });
    await wait();
    expect(did).toStrictEqual([`gripterm: ${PHRASE}`, 'gripterm: "\\r"']);
  });

  it('has not left when the line is not to be seen for a moment while the agent draws', async () => {
    const { teller, screen, did, wait, owed, become } = world({}, { takes: (line) => line });
    teller.look();
    await wait(50);
    become({ state: { kind: 'working' } });
    screen.line = '';
    await wait(100);
    screen.line = PHRASE;
    await wait();
    expect([did.length, owed().length]).toStrictEqual([1, 1]);
    become({ state: { kind: 'idle' } });
    await wait(250);
    screen.line = null;
    await wait(100);
    screen.line = PHRASE;
    await wait(500);
    expect([did.length, owed().length]).toStrictEqual([2, 1]);
  });

  it('has not left either when nobody has sent it and it is gone. Then it is written once more, unless the person was there', async () => {
    const [lost, theirs] = [world({}, { takes: (line) => line }), world({}, { takes: (line) => line })];
    for (const { teller, screen, become, wait } of [lost, theirs]) {
      teller.look();
      await wait(50);
      become({ state: { kind: 'working' } });
      await wait(100);
      screen.line = '';
    }
    theirs.screen.isInUse = true;
    await lost.wait();
    expect([lost.owed().length, theirs.owed().length]).toStrictEqual([1, 0]);
    lost.become({ state: { kind: 'idle' } });
    await lost.wait(300);
    expect(lost.did.filter((one) => one.includes('answered'))).toHaveLength(2);
  });

  it('waits for Enter while the agent has begun to work or asks something', async () => {
    const { teller, screen, did, wait, become } = world();
    screen.shows = (): string => '';
    teller.look();
    await wait(300);
    become({ state: { kind: 'working' } });
    screen.line = PHRASE;
    await wait();
    expect(did).toHaveLength(1);
    become({ state: { kind: 'idle' } });
    await wait();
    expect(did).toHaveLength(2);
  });

  it('is taken out of the line when it is not true any more: an answer has come after all, or the person has taken the news away', async () => {
    for (const owed of [[{ from: 12, answer: 'passed' }], []]) {
      const { teller, screen, did, wait, become } = world({ owed: [{ from: 12, answer: null }] }, { agent: { clears: 'clear' }, takes: () => '' });
      teller.look();
      await wait(50);
      become({ state: { kind: 'working' } });
      await wait(100);
      expect(screen.line).toBe(phraseFor(STOPPED));
      become({ owed });
      await wait(300);
      expect([did.slice(1), screen.line]).toStrictEqual([['gripterm: "clear"'], '']);
    }
  });

  it('stays there when the person has written something behind it, and where nobody knows a key for that', async () => {
    const [theirs, none] = [world({}, { agent: { clears: 'clear' } }), world({})];
    for (const { teller, become, wait } of [theirs, none]) { teller.look(); await wait(50); become({ state: { kind: 'working' } }); }
    theirs.screen.line = `${PHRASE} and more`;
    for (const { become } of [theirs, none]) become({ owed: [] });
    await theirs.wait();
    expect([theirs.did.length, none.did.length]).toStrictEqual([1, 1]);
  });

  it('goes with its question: a line that is hidden after Enter has taken it', async () => {
    const { teller, wait, owed } = world({}, { takes: () => null });
    teller.look();
    await wait();
    expect(owed()).toStrictEqual([]);
  });

  it('is nobody\'s business any more when the person has taken the news away, the program has ended or the window is closed', async () => {
    const [dropped, ended, closed] = [world(), world(), world()];
    for (const { teller, screen } of [dropped, ended, closed]) { screen.shows = (): string => ''; teller.look(); }
    await vi.advanceTimersByTimeAsync(300);
    dropped.become({ owed: [] });
    ended.hear({ kind: 'ended', code: 0, why: null });
    closed.teller.stop();
    for (const { screen } of [dropped, ended, closed]) screen.line = PHRASE;
    await vi.advanceTimersByTimeAsync(2000);
    expect([dropped.did.length, ended.did.length, closed.did.length]).toStrictEqual([1, 1, 1]);
  });
});

describe('the first words of an agent whose program takes none at its start', () => {
  const NEW = { firstWords: 'look at the plan', owed: [], isDone: null } as const;

  it('are typed when it is there and its line is empty. Its last answer nobody looks for: there is none', async () => {
    const { teller, screen, did, wait, words, become } = world({ ...NEW, state: { kind: 'starting' } });
    screen.isEndSeen = false;
    teller.look();
    await wait();
    expect(did).toStrictEqual([]);
    become({ state: { kind: 'idle' } });
    await wait();
    expect([did, words()]).toStrictEqual([['gripterm: look at the plan', 'gripterm: "\\r"'], null]);
  });

  it('are not typed when they went along with the start', async () => {
    const { teller, did, wait } = world({ ...NEW }, { agent: { beginsWith: (words) => ['--', words] } });
    teller.look();
    await wait();
    expect(did).toStrictEqual([]);
  });
});
