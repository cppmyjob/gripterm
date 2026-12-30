import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rowsIn } from '../testing/look';
import { find, inFront, lay, openPage, page, press, program, root } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
/** What the agents have said last. */
const said = async (...words: readonly (readonly [number, string])[]): Promise<void> => {
  program.say({ kind: 'words', words: words.map(([number, one]) => ({ terminal: at(number), words: one })) });
  await page.whenStable();
};
const below = (): readonly string[] => [...root().querySelectorAll('g-terminal-list .words')].map((one) => one.textContent);

describe('why somebody should come', () => {
  it('stands in the list with the words of the agent below the name, and in the white of a conclusion', async () => {
    await lay([terminal(1), marked(2, 'asks', { reason: { kind: 'asks', isEarlier: false, forMs: 720_000 } }), marked(3, 'unseen')]);
    await said([2, 'Shall I move it?'], [3, 'Two files are changed.']);
    expect(rowsIn(root())).toStrictEqual(['1 task 1 First Agent free now', '2 task 2 First Agent asks you 12 min Shall I move it?', '3 task 3 First Agent not seen yet now Two files are changed.']);
    expect([...root().querySelectorAll('g-terminal-list li button')].map((row) => row.classList.contains('marked'))).toStrictEqual([false, true, true]);
  });

  it('is as warm as the count above when the person has to answer: whoever waits, and whoever has asked in plain words, also the day before', async () => {
    const yesterday = { kind: 'asks', isEarlier: true, forMs: 0 } as const;
    await lay([terminal(1), terminal(2, { kind: 'waiting', about: null }), marked(3, 'asks'), marked(4, 'asks', { reason: yesterday }), marked(5, 'unseen'), marked(6, 'cut-off'), marked(7, 'asks', { state: { kind: 'working' } })]);
    const warm = [...root().querySelectorAll('g-terminal-list .calls .name')].map((name) => name.textContent);
    expect([warm, find('header .waiting').textContent.trim()]).toStrictEqual([['task 2', 'task 3', 'task 4'], '3 wait for you Alt+J']);
  });

  it('waits below the own word of the agent as long as it works', async () => {
    await lay([terminal(1), marked(2, 'asks', { state: { kind: 'working' } })]);
    expect([rowsIn(root())[1], root().querySelector('.marked')]).toStrictEqual(['2 task 2 First Agent working now', null]);
  });

  it('what it waits for stands below when its screen says so, and beside the word when not', async () => {
    await lay([terminal(1), terminal(2, { kind: 'waiting', about: 'permission prompt' })]);
    expect(rowsIn(root())[1]).toBe('2 task 2 First Agent waits for you: permission prompt now');
    await said([2, 'npm run build']);
    expect(rowsIn(root())[1]).toBe('2 task 2 First Agent waits for you now npm run build');
  });
});

describe('the words below the names', () => {
  const mouse = async (what: 'pointerleave' | 'pointermove'): Promise<void> => {
    find('g-terminal-list').dispatchEvent(new MouseEvent(what));
    await page.whenStable();
  };
  const seconds = async (count: number): Promise<void> => {
    vi.advanceTimersByTime(count * 1000);
    await page.whenStable();
  };

  it('neither come nor go while the mouse moves over the list: the next row would slip under it. The word beside them changes at once', async () => {
    await lay([terminal(1), marked(2, 'asks')]);
    await said([2, 'Shall I move it?']);
    await mouse('pointermove');
    await lay([marked(1, 'unseen'), terminal(2, { kind: 'working' })]);
    await said([1, 'It is done.']);
    expect(rowsIn(root())).toStrictEqual(['1 task 1 First Agent not seen yet now', '2 task 2 First Agent working now Shall I move it?']);
    await mouse('pointerleave');
    expect(rowsIn(root())).toStrictEqual(['1 task 1 First Agent not seen yet now It is done.', '2 task 2 First Agent working now']);
  });

  it('go on when the mouse has rested for two seconds', async () => {
    await lay([terminal(1), marked(2, 'asks')]);
    await mouse('pointermove');
    await said([2, 'Shall I move it?']);
    await seconds(1);
    expect(below()).toStrictEqual([]);
    await seconds(1);
    expect(below()).toStrictEqual(['Shall I move it?']);
  });
});

it('the list goes to the terminal that has come to the front, wherever the mouse is', async () => {
  const shown: string[] = [];
  vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function shows(this: HTMLElement) { shown.push(this.querySelector('.name')?.textContent ?? ''); });
  await lay([terminal(1), terminal(2), terminal(3)]);
  await press('task 3');
  expect([inFront(), shown.at(-1)]).toStrictEqual(['task 3', 'task 3']);
});
