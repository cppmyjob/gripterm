import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTheTerminal, rowsIn } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const FREE = terminal(1, { kind: 'idle' }, { group: 1 });
const OTHER = terminal(2);
const MAIL = [{ from: 12, words: 'It is slow' }, { from: 12, words: 'And it has failed' }];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

describe('what another agent has written', () => {
  const news = (): readonly [string, string] | null => { const line = root().querySelector<HTMLElement>('g-terminal-head .told'); return line === null ? null : [line.textContent.replaceAll('\u00A0', ' '), line.title]; };
  const asks = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

  it('is announced above the terminal until its agent was told, and there the person can read how it begins', async () => {
    await lay([{ ...FREE, mail: MAIL }, OTHER]);
    expect(news()).toStrictEqual(['t12 has written, not told yet', 't12: It is slow\n\nt12: And it has failed']);
    await lay([{ ...FREE, mail: [...MAIL, { from: 13, words: 'x' }] }, OTHER]);
    expect(news()?.[0]).toBe('t12, t13 have written, not told yet');
    // What came of a terminal comes first, and is told together with that.
    await lay([{ ...FREE, mail: MAIL, owed: [{ from: 12, answer: 'failed' }] }, OTHER]);
    expect(news()?.[0]).toContain('t12 answered: failed');
    await lay([FREE, OTHER]);
    expect(news()).toBeNull();
  });

  it('is lost with the window, so that asks before it closes, and it is counted while nobody sees it', async () => {
    const said = (): string | undefined => root().querySelector('header .unsent')?.textContent;
    await lay([FREE, OTHER]);
    expect(asks()).toBe(false);
    await lay([{ ...FREE, mail: MAIL }, OTHER]);
    expect([said(), asks()]).toStrictEqual([undefined, true]);
    await press('task 2');
    expect(said()).toBe('1 message not sent');
  });
});

describe('an agent that would go on writing without the person', () => {
  const ASKS: TerminalView = marked(1, 'writes-on', { group: 1, asks: { to: 12, name: 'the test', words: 'Once more' } });

  it('asks them: it is counted above and as warm in the list, and below its terminal they say whether it may', async () => {
    await lay([ASKS, OTHER]);
    program.say({ kind: 'words', words: [{ terminal: at(1), words: 'May it go on writing?' }] });
    await page.whenStable();
    expect([rowsIn(root())[0], find('g-terminal-list .calls .name').textContent, find('header .waiting').textContent]).toStrictEqual(['1 task 1 First Agent asks you now May it go on writing?', 'task 1', expect.stringContaining('1 waits for you')]);
    expect(find('g-writes-on-bar p').textContent.trim()).toBe('It has written to "the test" 10 times without a word from you. Next it would say: Once more');
    const keeps = (words: string): boolean => !find('g-writes-on-bar button', words).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect([keeps('Let it go on'), keeps('Do not send it')]).toStrictEqual([true, true]);
    for (const words of ['Let it go on', 'Do not send it']) await press(words);
    expect([program.deeds, inTheTerminal()]).toStrictEqual([[true, false].map((allowed) => ({ kind: 'let-write', terminal: at(1), to: 12, allowed })), true]);
  });

  it('can be answered without a mouse, and then the keyboard is in the terminal again', async () => {
    await lay([ASKS, OTHER]);
    await key('F6');
    expect(document.activeElement?.textContent).toBe('Let it go on');
    (document.activeElement as HTMLElement).click();
    await lay([FREE, OTHER]);
    expect([program.deeds.at(-1), inTheTerminal()]).toMatchObject([{ kind: 'let-write', allowed: true }, true]);
  });

  it('counts once, as somebody who waits. What waits with it is lost with the window all the same', async () => {
    await lay([OTHER, ASKS]);
    expect([find('header .waiting').textContent, root().querySelector('header .unsent'), window.dispatchEvent(new Event('beforeunload', { cancelable: true }))]).toStrictEqual([expect.stringContaining('1 waits'), null, false]);
  });

  it('is asked about in its own terminal only, and the question cannot be put aside without an answer', async () => {
    await lay([ASKS, OTHER]);
    expect(root().querySelector('g-terminal-list .offer')).toBeNull();
    await press('task 2');
    expect(root().querySelector('g-writes-on-bar')).toBeNull();
  });
});

describe('a terminal that closes by itself', () => {
  const TEST = terminal(7, { kind: 'idle' }, { name: 'test', group: 1, openedBy: 'task 1', opener: 1, closes: 'now' });

  it('says so above it, and when its work is done that only the person before it keeps it there', async () => {
    const says = async (closes: TerminalView['closes']): Promise<string> => { await lay([FREE, { ...TEST, closes }, OTHER]); return find('g-terminal-head .opened').textContent; };
    await lay([FREE, TEST, OTHER]);
    await press('test');
    expect([await says('later'), await says('now'), await says(null)]).toStrictEqual(['t7, opened by task 1, closes when it is done', 't7, opened by task 1, done: closes when you go on to another one', 't7, opened by task 1']);
  });

  it('takes the key with it that was meant for it and comes a moment too late: it does nothing to the next one', async () => {
    await lay([OTHER, FREE, TEST]);
    await press('test');
    program.forget();
    await lay([OTHER, FREE]);
    for (const [code, held] of [['KeyX', ALT], ['KeyA', {}]] as const) await key(code, held);
    expect([inFront(), program.deeds]).toStrictEqual(['task 1', []]);
    vi.advanceTimersByTime(1000);
    await key('KeyX', ALT);
    expect(program.deeds).toMatchObject([{ kind: 'let-go', terminal: at(1) }]);
  });

  it('but closed by the person themselves it leaves them where they go on at once', async () => {
    await lay([OTHER, FREE, TEST]);
    await press('test');
    await key('KeyX', ALT);
    await lay([OTHER, FREE]);
    program.forget();
    await key('KeyX', ALT);
    expect(program.deeds).toMatchObject([{ kind: 'let-go' }]);
  });

  it('leaves the person at the one that has opened it: there its answer comes', async () => {
    await lay([OTHER, FREE, terminal(6, { kind: 'idle' }, { group: 1 }), { ...TEST, openedBy: 'task 6', opener: 6 }, terminal(9)]);
    await press('test');
    await lay([OTHER, FREE, terminal(6, { kind: 'idle' }, { group: 1 }), terminal(9)]);
    expect(inFront()).toBe('task 6');
  });
});
