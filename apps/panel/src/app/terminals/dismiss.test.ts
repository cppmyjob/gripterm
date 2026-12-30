import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTheTerminal } from '../testing/look';
import { ALT, find, key, lay, openPage, page, press, program } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const HERE = { machine: 'home', number: 1 };
/** Whether the head of the terminal offers to take the question off the list. */
const isOffered = (): boolean => find('g-terminal-head').textContent.includes('Dismiss Alt+S');

describe('a question nobody will answer', () => {
  it.each([['a press', async () => { await press('Dismiss'); }], ['a key', async () => { await key('KeyS', ALT); }]])('is taken off the list with %s, and the keyboard stays with the agent', async (_how, away) => {
    await lay([marked(1, 'asks'), terminal(2)]);
    expect(isOffered()).toBe(true);
    const kept = find('g-terminal-head button', 'Dismiss').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await away();
    expect([kept, program.deeds, inTheTerminal()]).toStrictEqual([false, [{ kind: 'dismiss', terminal: HERE }], true]);
  });

  it('when there is none the key is for the agent', async () => {
    await lay([marked(1, 'unseen'), marked(2, 'asks')]);
    expect(isOffered()).toBe(false);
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
