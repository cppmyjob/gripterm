import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTheTerminal, rowsIn } from '../testing/look';
import { ALT, find, key, lay, openPage, page, program, root, send, write } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const HERE = { machine: 'home', number: 1 };
const buttons = (): readonly string[] => [...root().querySelectorAll('g-terminal-head button')].map((button) => button.textContent.trim());

describe('the note of the person', () => {
  it('stands beside the name and in the list, and a press on it is enough to write another one', async () => {
    await lay([terminal(1, { kind: 'idle' }, { note: 'waits for Ben' }), terminal(2)]);
    expect([rowsIn(root())[0], buttons()]).toStrictEqual(['1 task 1 First Agent free waits for Ben now', ['task 1', 'waits for Ben', 'Close']]);
    find('g-terminal-head .note').click();
    await page.whenStable();
    expect((document.activeElement as HTMLInputElement).value).toBe('waits for Ben');
    await write('note', '');
    await send();
    expect([program.deeds, inTheTerminal()]).toStrictEqual([[{ kind: 'note', terminal: HERE, note: '' }], true]);
  });

  it('has its place when there is none', async () => {
    await lay([terminal(1)]);
    expect(buttons()).toStrictEqual(['task 1', 'note', 'Close']);
  });

  it('is written without a mouse too: from the name to the next field', async () => {
    await lay([terminal(1)]);
    await key('KeyE', ALT);
    find('input[name=note]').focus();
    await write('note', 'waits for Ben');
    await send();
    expect(program.deeds).toStrictEqual([{ kind: 'note', terminal: HERE, note: 'waits for Ben' }]);
  });
});
