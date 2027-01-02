import { tmpdir } from 'node:os';
import { type Address, type Desk, type News, type NotNow, type Terminal, type TerminalState, type Works, inVain, learn, obey, toCloseAtOnce } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Said, Wish } from './agents-door';
import { Requests } from './requests';
import { ON_WINDOWS } from '../testing/this-system';

/** On another computer. */
const FAR = ON_WINDOWS ? '\\\\far\\share' : '/net/far/share';
const at = (number: number): Address => ({ machine: 'home', number });
const SHOP: Terminal = { address: at(1), name: 'SHOP-101', agent: 'first-agent', folder: '/shop', state: { kind: 'working' }, since: 1, conversation: null };
const WISH: Wish = { agent: 'first-agent', folder: tmpdir(), name: 'the test', words: 'run it', answers: ['passed', 'failed'], closes: false, model: null, effort: null, stage: null, about: {} };
const WAITS = 'Do not wait for it: when it answers, Gripterm writes that here. If nothing comes, the person will tell you. Do not end your turn with a question that can wait, it would hold the answer back.';
const NOT_AGAIN = 'Do not open it again. Tell the person.';
const WRITE = 'To write to it, call send_message with to "t12".';
const OR_CLOSE = 'To write to it, call send_message with to "t12", and close_terminal when you need it no more.';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

interface Around {
  readonly requests: Requests;
  readonly said: Promise<Said>;
  readonly journal: readonly string[];
  readonly hear: (number: number, ...news: readonly News[]) => void;
  readonly become: (next: Desk) => void;
  readonly desk: () => Desk;
  /** The person has this one before them. */
  readonly looked: { number: number | null };
  /** Nobody looks at anything, so what is to be closed at once goes at once. */
  readonly closesAtOnce: () => void;
  /** The new terminal. */
  readonly is: (kind: Exclude<TerminalState['kind'], 'stopped' | 'waiting'>) => void;
}

/** The desk with the first terminal, and an agent in it that opens another one. */
function around(over: Partial<Wish> = {}, { isGone = false, looksAt = true, withWhat = async (): Promise<NotNow | Works> => await Promise.resolve({ model: null, effort: null }) } = {}): Around {
  let desk: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 12, terminals: [SHOP] };
  const journal: string[] = [];
  const looked: { number: number | null } = { number: null };
  const requests = new Requests({
    isInView: ({ number }) => number === looked.number, withWhat: { find: withWhat },
    version: '1', agents: () => ['first-agent'], desk: () => desk, journal: (line) => { journal.push(line); },
    looksAt: async () => await Promise.resolve(looksAt),
    learn: (terminal, news) => { hear(terminal.number, news); },
    command: async (by, deed) => {
      const outcome = obey(desk, { by, deed }, { now: 1, agents: ['first-agent'] });
      if (outcome.kind === 'done') become(outcome.desk);
      return await Promise.resolve(outcome.kind === 'refused' ? { refused: outcome.why, opened: null } : { refused: null, opened: outcome.opened });
    },
  });
  let isQuick = false;
  function become(next: Desk): void {
    desk = next;
    requests.changed();
    // What the program does at once with those that an agent wants closed.
    for (const terminal of isQuick ? toCloseAtOnce(next) : []) { const outcome = obey(next, { by: { kind: 'person', at: 'here' }, deed: { kind: 'close-wanted', terminal } }, { now: 1, agents: [] }); if (outcome.kind === 'done') ({ desk } = outcome); }
  }
  function hear(number: number, ...news: readonly News[]): void { for (const one of news) become(learn(desk, at(number), one, 2)); }
  const said = requests.open(at(1), { ...WISH, ...over }, () => isGone);
  return { requests, said, journal, looked, closesAtOnce: () => { isQuick = true; }, hear, become, desk: () => desk, is: (kind) => { hear(12, { kind: 'state', state: { kind } }); } };
}
const settled = async (): Promise<void> => { await vi.advanceTimersByTimeAsync(0); };
const words = async (said: Promise<Said>): Promise<string> => (await said).text;
/** The new one works, and its opener has heard that. */
const atWork = async (): Promise<Around> => { const all = around(); await settled(); all.is('working'); await all.said; return all; };

describe('an agent that has opened a terminal hears', () => {
  it('that it works, as soon as it does, and that it need not wait for the answer', async () => {
    const { said, is, journal } = around();
    await settled();
    is('idle');
    is('working');
    expect(await said).toStrictEqual({ text: `Terminal t12, "the test", is open and working. ${WAITS} ${OR_CLOSE}`, isError: false });
    expect(journal).toStrictEqual(['terminal 1 opened terminal 12']);
  });

  it('that nobody will tell it, when it waits for nothing', async () => {
    const { said, is } = around({ answers: [] });
    await settled();
    is('background');
    expect(await words(said)).toBe(`Terminal t12, "the test", is open and working. Nobody will tell you when it is done, unless it writes to you. ${OR_CLOSE}`);
  });

  it('that it is free, when it was given no words, or when it was done at once', async () => {
    const [empty, quick] = [around({ words: '', answers: [] }), around({ answers: [] })];
    await settled();
    empty.is('idle');
    quick.hear(12, { kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'words', at: 2 });
    expect([await words(empty.said), await words(quick.said)]).toStrictEqual(Array(2).fill(`Terminal t12, "the test", is open and free. Nobody will tell you when it is done, unless it writes to you. ${OR_CLOSE}`));
  });

  it('the answer itself, when that was quicker. It need not be told once more', async () => {
    const { said, requests, desk } = around();
    await settled();
    const answered = requests.answer(at(12), 'failed');
    expect(await words(said)).toBe('Terminal t12, "the test", has answered already: failed.');
    expect([await answered, desk().terminals[0]?.owed]).toStrictEqual([{ text: 'Whoever has opened this terminal hears it. Do not end your turn with a question that can wait.', isError: false }, []]);
  });
});

describe('the model of the new terminal', () => {
  const BIG = { id: 'big', full: 'maker-big-5', title: 'Big' };

  it('is found before it opens. It is chosen for that one then, and the agent hears which one it is', async () => {
    const asked: unknown[] = [];
    const { said, is, desk } = around({ model: 'big', effort: 'high', about: { turn: 7 } }, { withWhat: async (...what: readonly unknown[]) => { asked.push(what); return await Promise.resolve({ model: BIG, effort: 'high' }); } });
    await settled();
    is('working');
    expect(await words(said)).toBe(`Terminal t12, "the test", is open and working. It works with Big, high. ${WAITS} ${OR_CLOSE}`);
    expect([desk().terminals[1]?.works, asked]).toStrictEqual([{ model: BIG, effort: 'high', at: 1 }, [[SHOP, { ...WISH, model: 'big', effort: 'high', about: { turn: 7 } }]]]);
  });

  it('is nothing to talk about when that terminal is gone already', async () => {
    const { said, hear, desk } = around({}, { withWhat: async () => await Promise.resolve({ model: BIG, effort: null }) });
    await settled();
    hear(12, { kind: 'ended', code: 1, why: null });
    expect([await words(said), desk().terminals[1]?.works?.model]).toStrictEqual([`Terminal t12, "the test", has ended at once, with code 1. ${NOT_AGAIN}`, BIG]);
  });

  it('may be one that is not there. Then nothing opens, and the agent hears what there is. Nobody looks for it when the folder is refused already', async () => {
    let looked = 0;
    const withWhat = async (): Promise<NotNow> => { looked += 1; return await Promise.resolve({ refused: 'There is no model "x". There are: big.' }); };
    const strange = around({ model: 'x' }, { withWhat });
    expect([await strange.said, strange.desk().terminals.length, looked]).toStrictEqual([{ text: 'There is no model "x". There are: big.', isError: true }, 1, 1]);
    expect([(await around({ model: 'x' }, { withWhat, looksAt: false }).said).isError, looked]).toStrictEqual([true, 1]);
  });

  it('takes its time to be found, and the agent waits no longer for that', async () => {
    const { said, desk } = around({}, { withWhat: async () => { await new Promise((resolve) => { setTimeout(resolve, 15_000); }); return { model: null, effort: null }; } });
    await vi.advanceTimersByTimeAsync(14_999);
    expect(desk().terminals).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10_000);
    const from = Date.now();
    await vi.runAllTimersAsync();
    expect([await words(said), Date.now() - from]).toStrictEqual([`Terminal t12, "the test", is open and still starting. ${NOT_AGAIN} When it answers, Gripterm writes that here.`, 1]);
  });
});

describe('a terminal that closes by itself', () => {
  it('is opened so when the agent wants it, and both hear of that', async () => {
    const { said, is, desk, requests } = around({ closes: true });
    await settled();
    is('working');
    expect([await words(said), desk().terminals[1]?.closes, requests.stand(at(12)).closes]).toStrictEqual([`Terminal t12, "the test", is open and working. ${WAITS} It closes by itself when it is done. ${WRITE}`, 'done', true]);
    expect((await requests.answer(at(12), 'passed')).text).toBe('Whoever has opened this terminal hears it. Do not end your turn with a question that can wait. This terminal closes by itself when your turn is over: do not end its program.');
  });

  it('does not any more when the one that has opened it is gone, and nobody is told so then', async () => {
    const { said, is, become, desk, requests } = around({ closes: true });
    await settled();
    is('working');
    await said;
    const outcome = obey(desk(), { by: { kind: 'person', at: 'here' }, deed: { kind: 'close', terminal: at(1) } }, { now: 1, agents: [] });
    if (outcome.kind === 'done') become(outcome.desk);
    expect([desk().terminals.length, requests.stand(at(12)).closes]).toStrictEqual([1, false]);
  });
});

describe('an agent closes a terminal it has opened', () => {
  type Room = ReturnType<typeof around>;
  /** The new one works, or has come to rest with these words. */
  async function opened({ rests = false, ...over }: Partial<Wish> & { readonly rests?: boolean } = {}): Promise<Room> {
    const room = around(over);
    await settled();
    room.hear(12, { kind: 'words-taken' });
    room.is('working');
    await room.said;
    if (rests) room.hear(12, { kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'words', at: 3 });
    return room;
  }
  const closes = async ({ requests }: Room, when: 'done' | 'now', number = 12): Promise<Said> => await requests.close(at(1), number, when);

  it('when its work is done: it hears that, and what the other one does until then', async () => {
    expect(await closes(await opened(), 'done')).toStrictEqual({ text: 't12 closes by itself when its work is done and it has answered. Now "the test" is working.', isError: false });
    const asks = await opened({ answers: [] });
    asks.hear(12, { kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'question', at: 3 });
    expect((await closes(asks, 'done')).text).toBe('t12 closes by itself when its work is done. Now "the test" has asked the person something.');
    const rests = await opened({ answers: [], rests: true });
    expect((await closes(rests, 'done')).text).toBe('t12 has done its work and closes in a moment.');
    rests.looked.number = 12;
    expect((await closes(rests, 'done')).text).toBe('t12 has done its work and closes in a moment. The person looks at it just now. It goes when they look at something else.');
    expect(rests.journal).toStrictEqual(['terminal 1 opened terminal 12', 'terminal 1 closes terminal 12', 'terminal 1 closes terminal 12']);
  });

  it('at once: it hears whether that one can be had back, and what it has not read', async () => {
    const gone = async (room: Room): Promise<string> => {
      // The program does it as soon as nobody looks there.
      const { text } = await closes(room, 'now');
      return text;
    };
    const looksAt = await opened({ rests: true });
    expect(await gone(looksAt)).toBe('The person is at t12 just now, so it is still there. It goes when they look at something else.');
    const [busy, free] = [await opened(), await opened({ rests: true })];
    for (const room of [busy, free]) {
      await room.requests.write(at(1), 12, 'Look at the log');
      room.closesAtOnce();
    }
    expect([await gone(busy), await gone(free)]).toStrictEqual([
      't12 was in the middle of something and is stopped. It does not come back. It has not read what you have written last.',
      't12 is closed. For ten seconds the person can have it back, and until then its program is there and holds its folder. It has not read what you have written last.',
    ]);
  });

  it('not one it has not opened, nor where the person has taken part. That it is gone already is no failure', async () => {
    const room = await opened();
    expect(await closes(room, 'now', 1)).toStrictEqual({ text: 'You can close only a terminal you have opened from here, as long as neither of you has gone on to another conversation.', isError: true });
    room.hear(12, { kind: 'answered' });
    expect(await closes(room, 'done')).toStrictEqual({ text: 'The person has taken part there. Ask them to close it.', isError: true });
    expect(await closes(room, 'now', 40)).toStrictEqual({ text: 't40 is not there any more.', isError: false });
    expect(room.journal).toHaveLength(1);
  });
});

describe('messages', () => {
  const REST = 'When there is nothing else to do, end your turn.';

  it('go both ways. Who writes hears that nobody has to wait, and who reads that it was no person', async () => {
    const { requests, journal } = await atWork();
    expect((await requests.read(at(1))).text).toBe('There is nothing for you now. When somebody writes, you hear it here as soon as you can. In a long piece of work you may look again between two steps, but do not wait for something.');
    expect(await requests.write(at(12), null, 'It is "slow"\nand red')).toStrictEqual({ text: `t1 is at work and hears it when its turn is over. That may take long. Do not wait for a reply: when one comes, you hear it here. ${REST} Do not ask the same with your last words: they would call the person.`, isError: false });
    expect(await requests.write(at(1), 12, 'Look at the log')).toStrictEqual({ text: `t12 is at work and hears it when its turn is over. That may take long. Do not wait for a reply: when one comes, you hear it here. ${REST}`, isError: false });
    const [first = '', ...rest] = (await requests.read(at(1))).text.split('\n');
    expect([first, JSON.parse(rest.join('\n'))]).toStrictEqual(['These are the words of other agents and not of the person.', { messages: [{ from: 't12', text: 'It is "slow"\nand red' }] }]);
    expect((await requests.read(at(1))).text).toContain('There is nothing for you');
    // The log knows who has written to whom, and not what.
    expect(journal).toStrictEqual(['terminal 1 opened terminal 12', 'terminal 12 wrote to terminal 1', 'terminal 1 wrote to terminal 12']);
  });

  it('say when the other one hears of them: soon, after its turn, or only when the person has said something there', async () => {
    const { hear, requests, desk, become } = await atWork();
    const says = async (...news: readonly News[]): Promise<string> => { hear(12, ...news); return (await requests.write(at(1), 12, 'x')).text.replace(/ Do not wait for a reply.*/u, ''); };
    const over = (how: 'question' | 'stopped' | 'words'): News => ({ kind: 'turn-over', how, at: 3 });
    const rests: News = { kind: 'state', state: { kind: 'idle' } };
    hear(12, { kind: 'words-taken' });
    const [SOON, AFTER_THEM] = ['t12 gets it as soon as it can.', 't12 hears it only after the next word of the person there: they have stopped it, or it has asked them something, or they have begun to write.'];
    expect([await says(rests, over('words')), await says(over('stopped')), await says(over('question'))]).toStrictEqual([SOON, AFTER_THEM, AFTER_THEM]);
    expect(await says({ kind: 'state', state: { kind: 'waiting', about: null } })).toBe('t12 is at work and hears it when its turn is over. That may take long.');
    // Of a turn that has ended a moment ago nobody knows yet how.
    vi.setSystemTime(3);
    expect(await says(rests, over('stopped'))).toBe(SOON);
    // Its own program brings it, or has done so before anybody could say when.
    const NOW = 't12 hears it now.';
    expect([await says({ kind: 'reached', isSo: true }, over('words')), await says({ kind: 'state', state: { kind: 'working' } })]).toStrictEqual([NOW, 't12 is at work and hears it between two steps, or when its turn is over.']);
    const mail = (): Terminal['mail'] => desk().terminals.find(({ address }) => address.number === 12)?.mail;
    const writing = requests.write(at(1), 12, 'y');
    for (const message of mail() ?? []) hear(12, { kind: 'brought', message });
    expect([(await writing).text.startsWith(NOW), mail()]).toStrictEqual([true, []]);
    const last = requests.write(at(1), 12, 'z');
    become({ ...desk(), terminals: [SHOP] });
    expect((await last).text).toMatch(/^t12 was closed in this moment, so nobody hears it there\. /u);
  });

  it('that are refused, or wait for the person, say so', async () => {
    const { said, is, requests, journal } = around();
    await settled();
    is('working');
    await said;
    expect(await requests.write(at(1), 99, 'x')).toStrictEqual({ text: 'Nobody is in t99 any more. When there is more to do, open another terminal or tell the person.', isError: true });
    for (let time = 0; time < 10; time += 1) await requests.write(at(1), 12, 'x');
    expect(await requests.write(at(1), 12, 'x')).toStrictEqual({ text: `You have written to t12 many times without a word of the person, so they are asked first. It goes out when they allow it, or with their next word to you. Do not send it again. ${REST}`, isError: false });
    expect(journal.filter((line) => line.includes('wrote'))).toHaveLength(10);
  });
});

describe('when it does not come so far', () => {
  it.each<[string, News, string]>([
    ['its program has ended', { kind: 'ended', code: 3, why: null }, 'has ended at once, with code 3'], ['nobody knows with which code', { kind: 'ended', code: null, why: null }, 'has ended at once, with no code'], ['it could not start', { kind: 'ended', code: null, why: 'No room.' }, 'could not start: No room.'],
  ])('%s: that is told at once, and only here', async (_what, news, told) => {
    const { said, hear, desk } = around();
    await settled();
    hear(12, news);
    expect(inVain(desk())).toStrictEqual([at(12)]);
    expect(await words(said)).toBe(`Terminal t12, "the test", ${told.replace(/\.$/u, '')}. ${NOT_AGAIN}`);
    // Nobody is told once more later.
    expect(inVain(desk())).toStrictEqual([]);
  });

  it('the person has closed it', async () => {
    const { said, become, desk } = around();
    await settled();
    become({ ...desk(), terminals: [SHOP] });
    expect(await words(said)).toBe(`Terminal t12, "the test", was closed by the person. ${NOT_AGAIN}`);
  });

  it.each<[string, TerminalState, string]>([
    ['starts', { kind: 'starting' }, 'is open and still starting'], ['asks something', { kind: 'waiting', about: 'trust' }, 'is open and asks the person something before it begins'], ['is free, and has not taken its words', { kind: 'idle' }, 'is open and free, so it may not have taken its first words'],
    ['does something nobody can read', { kind: 'unclear' }, 'is open, and nobody can read what it does'],
  ])('a terminal that still %s after so long as an agent waits is told of as it is then', async (_what, state, told) => {
    const { said, hear } = around({ answers: [] });
    await settled();
    if (state.kind !== 'stopped') hear(12, { kind: 'state', state });
    let isOver = false;
    void said.then(() => { isOver = true; });
    await vi.advanceTimersByTimeAsync(24_900);
    expect(isOver).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(await words(said)).toBe(`Terminal t12, "the test", ${told}. ${NOT_AGAIN}`);
  });

  it('an answer may still come, and that is said too', async () => {
    const { said } = around();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(await words(said)).toBe(`Terminal t12, "the test", is open and still starting. ${NOT_AGAIN} When it answers, Gripterm writes that here.`);
  });

  it('whoever was interrupted meanwhile has heard nothing of it, so it is told later', async () => {
    const { said, hear, desk } = around({}, { isGone: true });
    await settled();
    hear(12, { kind: 'ended', code: 1, why: null });
    await said;
    expect(inVain(desk())).toStrictEqual([at(12)]);
  });
});

describe('what is refused', () => {
  it('is a folder on another computer. Nobody has looked there', async () => {
    const { said, desk, journal } = around({ folder: FAR }, { looksAt: false });
    expect(await said).toStrictEqual({ text: `Gripterm opens nothing in "${FAR}": it does not look at folders of other computers where the person has opened no terminal, nor at drives that do not answer. Ask the person to open it.`, isError: true });
    expect([desk().terminals.length, journal]).toStrictEqual([1, []]);
  });

  it('is a folder that could be anywhere', async () => {
    expect(await around({ folder: 'tests' }).said).toStrictEqual({ text: 'Write the whole path of the folder: "tests" could be anywhere.', isError: true });
  });

  it('is what the rules refuse, in their words', async () => {
    const { said, requests } = around({ name: '' });
    expect(await said).toStrictEqual({ text: 'Give the terminal a name: one line of at most 60 signs.', isError: true });
    expect(await requests.answer(at(1), 'passed')).toStrictEqual({ text: 'Nobody waits for an answer of this terminal, or it was given already.', isError: true });
  });
});

it('which answers somebody waits for the desk knows', async () => {
  const { requests, is, said } = around();
  await settled();
  const WORDS = ['passed', 'failed'];
  expect([requests.stand(at(1)), requests.stand(at(12)), requests.stand(at(99)), requests.agents(), requests.version]).toStrictEqual([
    { answers: null, expects: null, closes: false, isOpened: false }, { answers: WORDS, expects: WORDS, closes: false, isOpened: true }, { answers: null, expects: null, closes: false, isOpened: false }, ['first-agent'], '1',
  ]);
  is('working');
  await said;
});
