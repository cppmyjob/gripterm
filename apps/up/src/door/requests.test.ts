import { tmpdir } from 'node:os';
import { type Address, type Desk, type News, type Terminal, type TerminalState, inVain, learn, obey } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Said, Wish } from './agents-door';
import { Requests } from './requests';

const at = (number: number): Address => ({ machine: 'home', number });
const SHOP: Terminal = { address: at(1), name: 'SHOP-101', agent: 'first-agent', folder: '/shop', state: { kind: 'working' }, since: 1, conversation: null };
const WISH: Wish = { agent: 'first-agent', folder: tmpdir(), name: 'the test', words: 'run it', answers: ['passed', 'failed'], closes: false };
const WAITS = 'Do not wait for it: when it answers, Gripterm writes that here. If nothing comes, the person will tell you. Do not end your turn with a question that can wait, it would hold the answer back.';
const NOT_AGAIN = 'Do not open it again. Tell the person.';
const WRITE = 'To write to it, call send_message with to "t12".';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

interface Around {
  readonly requests: Requests;
  readonly said: Promise<Said>;
  readonly journal: readonly string[];
  readonly hear: (number: number, ...news: readonly News[]) => void;
  readonly become: (next: Desk) => void;
  readonly desk: () => Desk;
  /** The new terminal. */
  readonly is: (kind: Exclude<TerminalState['kind'], 'stopped' | 'waiting'>) => void;
}

/** The desk with the first terminal, and an agent in it that opens another one. */
function around(over: Partial<Wish> = {}, { isGone = false, looksAt = true } = {}): Around {
  let desk: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 12, terminals: [SHOP] };
  const journal: string[] = [];
  const requests = new Requests({
    version: '1', agents: () => ['first-agent'], desk: () => desk, journal: (line) => { journal.push(line); },
    looksAt: async () => await Promise.resolve(looksAt),
    learn: (terminal, news) => { hear(terminal.number, news); },
    command: async (by, deed) => {
      const outcome = obey(desk, { by, deed }, { now: 1, agents: ['first-agent'] });
      if (outcome.kind === 'done') become(outcome.desk);
      return await Promise.resolve(outcome.kind === 'refused' ? { refused: outcome.why, opened: null } : { refused: null, opened: outcome.opened });
    },
  });
  function become(next: Desk): void { desk = next; requests.changed(); }
  function hear(number: number, ...news: readonly News[]): void { for (const one of news) become(learn(desk, at(number), one, 2)); }
  const said = requests.open(at(1), { ...WISH, ...over }, () => isGone);
  return { requests, said, journal, hear, become, desk: () => desk, is: (kind) => { hear(12, { kind: 'state', state: { kind } }); } };
}
const settled = async (): Promise<void> => { await vi.advanceTimersByTimeAsync(0); };
const words = async (said: Promise<Said>): Promise<string> => (await said).text;

describe('an agent that has opened a terminal hears', () => {
  it('that it works, as soon as it does, and that it need not wait for the answer', async () => {
    const { said, is, journal } = around();
    await settled();
    is('idle');
    is('working');
    expect(await said).toStrictEqual({ text: `Terminal t12, "the test", is open and working. ${WAITS} ${WRITE}`, isError: false });
    expect(journal).toStrictEqual(['terminal 1 opened terminal 12']);
  });

  it('that nobody will tell it, when it waits for nothing', async () => {
    const { said, is } = around({ answers: [] });
    await settled();
    is('background');
    expect(await words(said)).toBe(`Terminal t12, "the test", is open and working. Nobody will tell you when it is done, unless it writes to you. ${WRITE}`);
  });

  it('that it is free, when it was given no words, or when it was done at once', async () => {
    const [empty, quick] = [around({ words: '', answers: [] }), around({ answers: [] })];
    await settled();
    empty.is('idle');
    quick.hear(12, { kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'words', at: 2 });
    expect([await words(empty.said), await words(quick.said)]).toStrictEqual(Array(2).fill(`Terminal t12, "the test", is open and free. Nobody will tell you when it is done, unless it writes to you. ${WRITE}`));
  });

  it('the answer itself, when that was quicker. It need not be told once more', async () => {
    const { said, requests, desk } = around();
    await settled();
    const answered = requests.answer(at(12), 'failed');
    expect(await words(said)).toBe('Terminal t12, "the test", has answered already: failed.');
    expect([await answered, desk().terminals[0]?.owed]).toStrictEqual([{ text: 'Whoever has opened this terminal hears it. Do not end your turn with a question that can wait.', isError: false }, []]);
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

describe('messages', () => {
  const REST = 'When there is nothing else to do, end your turn.';

  it('go both ways. Who writes hears that nobody has to wait, and who reads that it was no person', async () => {
    const { said, is, requests, journal } = around();
    await settled();
    is('working');
    await said;
    expect((await requests.read(at(1))).text).toBe('There is nothing for you now. When somebody has written, Gripterm writes that here after your turn. In a long piece of work you may look again between two steps, but do not wait for something.');
    expect(await requests.write(at(12), null, 'It is "slow"\nand red')).toStrictEqual({ text: `t1 is at work and hears it when its turn is over. That may take long. Do not wait for a reply: when one comes, Gripterm writes that here. ${REST} Do not ask the same with your last words: they would call the person.`, isError: false });
    expect(await requests.write(at(1), 12, 'Look at the log')).toStrictEqual({ text: `t12 is at work and hears it when its turn is over. That may take long. Do not wait for a reply: when one comes, Gripterm writes that here. ${REST}`, isError: false });
    const [first = '', ...rest] = (await requests.read(at(1))).text.split('\n');
    expect([first, JSON.parse(rest.join('\n'))]).toStrictEqual(['These are the words of other agents and not of the person.', { messages: [{ from: 't12', text: 'It is "slow"\nand red' }] }]);
    expect((await requests.read(at(1))).text).toContain('There is nothing for you');
    // The log knows who has written to whom, and not what.
    expect(journal).toStrictEqual(['terminal 1 opened terminal 12', 'terminal 12 wrote to terminal 1', 'terminal 1 wrote to terminal 12']);
  });

  it('say when the other one hears of them: soon, after its turn, or only when the person has said something there', async () => {
    const { said, is, hear, requests } = around();
    await settled();
    is('working');
    await said;
    const says = async (...news: readonly News[]): Promise<string> => { hear(12, ...news); return (await requests.write(at(1), 12, 'x')).text.replace(/ Do not wait for a reply.*/u, ''); };
    const over = (how: 'question' | 'stopped' | 'words'): News => ({ kind: 'turn-over', how, at: 3 });
    const rests: News = { kind: 'state', state: { kind: 'idle' } };
    hear(12, { kind: 'words-taken' });
    const AFTER_THEM = 't12 hears it only after the next word of the person there: they have stopped it, or it has asked them something, or they have begun to write.';
    expect([await says(rests, over('words')), await says(over('stopped')), await says(over('question'))]).toStrictEqual(['t12 gets it as soon as it can.', AFTER_THEM, AFTER_THEM]);
    expect(await says({ kind: 'state', state: { kind: 'waiting', about: null } })).toBe('t12 is at work and hears it when its turn is over. That may take long.');
    // Of a turn that has ended a moment ago nobody knows yet how.
    vi.setSystemTime(3);
    expect(await says(rests, over('stopped'))).toBe('t12 gets it as soon as it can.');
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
    const { said, desk, journal } = around({ folder: '\\\\far\\share' }, { looksAt: false });
    expect(await said).toStrictEqual({ text: 'Gripterm opens nothing in "\\\\far\\share": it does not look at folders of other computers where the person has opened no terminal, nor at drives that do not answer. Ask the person to open it.', isError: true });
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
