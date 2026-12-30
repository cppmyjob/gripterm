import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rowsIn } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, program, root } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const MAIN = terminal(1, { kind: 'working' }, { group: 1 });
const REVIEW = marked(7, 'asks', { name: 'review', group: 1, openedBy: 'task 1' });
const TEST = terminal(8, { kind: 'background' }, { name: 'test', group: 1 });
const OTHER = terminal(2);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

describe('a group in the list', () => {
  it('has one number, that of its first one. The others stand below it in one row each', async () => {
    await lay([MAIN, REVIEW, TEST, OTHER]);
    program.say({ kind: 'words', words: [{ terminal: at(7), words: 'Is the old list still used?' }] });
    await page.whenStable();
    expect(rowsIn(root())).toStrictEqual(['1 task 1 First Agent working now', 'review First Agent asks you now Is the old list still used?', 'test First Agent still running now', '2 task 2 First Agent free now']);
    expect([...root().querySelectorAll('g-terminal-list li')].map((row) => row.classList.contains('under'))).toStrictEqual([false, true, true, false]);
    expect(find('g-terminal-list li button', 'review').title).toBe('review (t7)');
  });

  it.each<[string, Partial<TerminalView>]>([
    ['waits for you', { state: { kind: 'waiting', about: 'permission prompt' } }], ['unclear', { state: { kind: 'unclear' } }], ['asked earlier', { reason: { kind: 'asks', isEarlier: true, forMs: 0 } }],
    ['was cut off', { reason: { kind: 'cut-off', isEarlier: true, forMs: 0 } }], ['command cut off', { reason: { kind: 'command-cut-off', isEarlier: true, forMs: 0 } }], ['ended with code 1', { state: { kind: 'stopped', code: 1, why: null } }],
  ])('in one row the word is short, so that the name can be read: %s', async (word, over) => {
    await lay([MAIN, terminal(8, { kind: 'idle' }, { group: 1, name: 'test', ...over })]);
    expect(rowsIn(root())[1]).toBe(`test First Agent ${word} now`);
  });

  it('gets a new one from an agent only when the mouse has come to rest: the next row would slip under it. One from the person is there at once', async () => {
    const mouse = async (what: 'pointerleave' | 'pointermove'): Promise<void> => { find('g-terminal-list').dispatchEvent(new MouseEvent(what)); await page.whenStable(); };
    await lay([MAIN, OTHER]);
    await mouse('pointermove');
    await lay([MAIN, REVIEW, TEST, OTHER]);
    expect(rowsIn(root()).map((row) => row.slice(0, 6))).toStrictEqual(['1 task', 'test F', '2 task']);
    await mouse('pointerleave');
    expect(rowsIn(root())).toHaveLength(4);
    await mouse('pointermove');
    await lay([MAIN, { ...REVIEW, reason: null }, OTHER]);
    expect(rowsIn(root())[1]).toBe('review First Agent free now');
  });
});

describe('Alt with a number', () => {
  const release = (which = 'Alt'): void => { document.dispatchEvent(new KeyboardEvent('keyup', { key: which, bubbles: true })); };

  it('leads to the first of a group, and pressed again while Alt is held to the next one in it, round and round', async () => {
    await lay([OTHER, MAIN, REVIEW, TEST]);
    const fronts: string[] = [];
    for (let time = 0; time < 5; time += 1) { await key('Digit2', ALT); release('2'); fronts.push(inFront()); }
    expect(fronts).toStrictEqual(['task 1', 'review', 'test', 'task 1', 'review']);
    release();
    await key('Digit2', ALT);
    await key('Digit1', ALT);
    await key('Digit1', ALT);
    expect(inFront()).toBe('task 2');
    await key('Digit2', ALT);
    expect(inFront()).toBe('task 1');
  });
});
