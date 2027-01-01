import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTheTerminal } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root } from '../testing/open-page';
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

const HERE = { machine: 'home', number: 1 };
const OFFER = 'No answer needed';
/** What the list offers below a terminal, and the words above that. */
const offered = (): readonly string[] => [...root().querySelectorAll('g-terminal-list .words, g-terminal-list .offer')].map((one) => one.textContent.trim().replaceAll(/\s+/gu, ' '));
const asked = async (): Promise<void> => {
  program.say({ kind: 'words', words: [{ terminal: HERE, words: 'Shall I move it?' }] });
  await page.whenStable();
};
/** With the mouse. `times` is 2 for the second press of a double click. */
const click = async (times = 1): Promise<void> => {
  find('g-terminal-list .offer').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: times }));
  await page.whenStable();
};

describe('a question nobody will answer', () => {
  it.each([['a press', click], ['a press of Enter on it', async () => { find('g-terminal-list .offer').focus(); await press(OFFER); }], ['a key', async () => { await key('KeyS', ALT); }]])('is taken off the list with %s, and the keyboard stays with the agent', async (_how, away) => {
    await lay([marked(1, 'asks'), terminal(2)]);
    expect(offered()).toStrictEqual(['No answer needed Alt+S']);
    const kept = find('g-terminal-list .offer').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await away();
    expect([kept, program.deeds, inTheTerminal()]).toStrictEqual([false, [{ kind: 'dismiss', terminal: HERE }], true]);
  });

  it('has the way to do so right below it, as long as its terminal is in front. What was cut off has one too', async () => {
    await lay([marked(1, 'asks'), marked(2, 'cut-off')]);
    await asked();
    expect(offered()).toStrictEqual(['Shall I move it?', 'No answer needed Alt+S']);
    await press('task 2');
    expect(offered()).toStrictEqual(['Shall I move it?', 'Leave it so Alt+S']);
  });

  it('comes and goes with that when the mouse does not move over the list, and goes at once when it is pressed', async () => {
    const mouse = async (what: 'pointerleave' | 'pointermove'): Promise<void> => { find('g-terminal-list').dispatchEvent(new MouseEvent(what)); await page.whenStable(); };
    await lay([terminal(1), terminal(2)]);
    await mouse('pointermove');
    await lay([marked(1, 'asks'), terminal(2)]);
    await asked();
    expect(offered()).toStrictEqual([]);
    await mouse('pointerleave');
    expect(offered()).toHaveLength(2);
    await mouse('pointermove');
    await click(2);
    expect([offered().length, program.deeds]).toStrictEqual([2, []]);
    await click();
    expect([offered(), program.deeds]).toStrictEqual([[], [{ kind: 'dismiss', terminal: HERE }]]);
  });

  it('takes no second press with it: the next row or "New terminal" has come under the mouse by then, and does nothing', async () => {
    await lay([marked(1, 'asks'), terminal(2)]);
    await click();
    for (const words of ['task 2', 'New terminal']) {
      find('g-terminal-list button', words).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
      await page.whenStable();
    }
    expect([inFront(), root().querySelector('g-new-terminal')]).toStrictEqual(['task 1', null]);
  });

  it('and the way to do so are in sight, also in a list that is longer than the window', async () => {
    const shown: string[] = [];
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function shows(this: HTMLElement) { shown.push(this.className.replace(/ .*/u, '')); });
    await lay([terminal(1), terminal(2)]);
    await press('task 2');
    await lay([terminal(1), marked(2, 'asks')]);
    expect(shown.at(-1)).toBe('offer');
  });

  it('when there is none the key is for the agent', async () => {
    await lay([marked(1, 'unseen'), marked(2, 'asks')]);
    expect(offered()).toStrictEqual([]);
    program.forget();
    await key('KeyS', ALT);
    expect(program.deeds).toContainEqual({ kind: 'type', terminal: HERE, text: '\u001Bs' });
  });

  it('behind the form for a new terminal nobody sees which one that would be', async () => {
    await lay([marked(1, 'asks')]);
    await key('KeyN', ALT);
    await key('KeyS', ALT);
    expect(program.deeds).toStrictEqual([]);
  });
});

it('whoever is ready for the next stage has no such button: to take the mark off would be no answer', async () => {
  await lay([terminal(1, { kind: 'idle' }, { reason: { kind: 'ready', stage: 'PR', isEarlier: false, forMs: 0 }, call: 1 })]);
  expect([find('g-terminal-list .state').textContent, root().querySelector('g-terminal-list .offer')]).toStrictEqual(['ready for PR', null]);
});
