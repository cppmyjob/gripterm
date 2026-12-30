import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, recent, textFile } from './testing/files';
import { appears, isText, opened, shown, tell, text, withFiles } from './testing/files-page';
import { inTheTerminal } from './testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, root, write } from './testing/open-page';
import { terminal } from './testing/pretend-connection';

const BEGUN: Partial<TerminalView> = { begun: true };
const idle = (number: number, over: Partial<TerminalView> = {}): TerminalView => terminal(number, { kind: 'idle' }, over);
/** What the header says about messages; null when it says nothing. */
const said = (): string | null => root().querySelector('header .unsent')?.textContent ?? null;
const asks = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

describe('a message that is begun in the line of an agent', () => {
  it('keeps the window from closing without a question, wherever it stands', async () => {
    await lay([idle(1), idle(2)]);
    expect(asks()).toBe(false);
    for (const all of [[idle(1, BEGUN), idle(2)], [idle(1), idle(2, BEGUN)]]) {
      await lay(all);
      expect(asks()).toBe(true);
    }
  });

  it('is counted while nobody sees it, and a press shows it: the terminal it stands in', async () => {
    await lay([idle(1, BEGUN), idle(2), idle(3, BEGUN), idle(4, BEGUN)]);
    expect([inFront(), said()]).toStrictEqual(['task 1', '2 messages not sent']);
    expect(find('header .unsent').title).toBe('task 3, task 4');
    await press('messages not sent');
    expect([inFront(), said(), inTheTerminal()]).toStrictEqual(['task 3', '2 messages not sent', true]);
    await lay([idle(1), idle(2), idle(3, BEGUN), idle(4)]);
    expect(said()).toBeNull();
  });

  it('what an agent is to begin with is not counted while it only starts. The window asks all the same', async () => {
    await lay([idle(1), terminal(2, { kind: 'starting' }, BEGUN)]);
    expect([said(), asks()]).toStrictEqual([null, true]);
    await lay([idle(1), terminal(2, { kind: 'waiting', about: null }, BEGUN)]);
    expect(said()).toBe('1 message not sent');
  });

  it('is not seen under a form, under the settings and under a file in the whole width. What covers it steps aside', async () => {
    await lay([idle(1, BEGUN)]);
    await withFiles(recent('a.ts'));
    await opened('a.ts', textFile(at('a.ts'), 'one'));
    for (const cover of ['KeyN', 'KeyK']) {
      expect(said()).toBeNull();
      await key(cover, ALT);
      expect(said()).toBe('1 message not sent');
      await press('message not sent');
      expect([said(), find('.terminal').hasAttribute('inert'), inTheTerminal()]).toStrictEqual([null, false, true]);
    }
    await press('Settings');
    await press('message not sent');
    expect([said(), root().querySelector('g-settings')]).toStrictEqual([null, null]);
  });
});

describe('a message that is begun beside a file in the whole width', () => {
  const field = (): HTMLInputElement | null => root().querySelector('g-reply input');
  beforeEach(async () => {
    await lay([idle(1), idle(2)]);
    await withFiles(recent('a.ts'));
    await opened('a.ts', textFile(at('a.ts'), 'one'));
    await key('KeyK', ALT);
    await write('reply', 'look at this');
  });

  it('is counted when its field is gone: the file is narrow, or another terminal is in front. A press brings both back', async () => {
    expect([said(), asks()]).toStrictEqual([null, true]);
    await key('KeyK', ALT);
    expect(said()).toBe('1 message not sent');
    await press('message not sent');
    expect([said(), field()?.value, document.activeElement === field()]).toStrictEqual([null, 'look at this', true]);
    await key('Digit2', ALT);
    expect(said()).toBe('1 message not sent');
    await press('message not sent');
    expect([inFront(), said(), field()?.value]).toStrictEqual(['task 1', null, 'look at this']);
  });

  it('a file that was closed is opened again, and so are the files', async () => {
    await key('Escape');
    await shown(false);
    expect([root().querySelector('g-file-view'), said()]).toStrictEqual([null, '1 message not sent']);
    await press('message not sent');
    await shown();
    await isText(textFile(at('a.ts'), 'one'));
    await tell('before', { text: null });
    await appears('.cm-content', 'one');
    expect([text('g-file-view h3'), said(), field()?.value]).toStrictEqual(['a.ts', null, 'look at this']);
  });

  it('with the files closed the file is still there, and comes back in the whole width', async () => {
    await key('KeyF', ALT);
    await shown(false);
    expect(said()).toBe('1 message not sent');
    await press('message not sent');
    await shown();
    expect([said(), field()?.value]).toStrictEqual([null, 'look at this']);
  });
});
