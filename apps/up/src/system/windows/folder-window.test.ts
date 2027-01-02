import { beforeEach, expect, it, vi } from 'vitest';
import { FolderWindow } from './folder-window';
import type { askWindows as realAsk } from './ask-windows';
import { ON_WINDOWS } from '../../testing/this-system';

/** No test opens a window in front of somebody. The real one is tried in tests/folder-window.test.ts, where nobody sees it. */
const askWindows = vi.hoisted(() => vi.fn<typeof realAsk>());
vi.mock('./ask-windows', () => ({ askWindows }));

let folders = new FolderWindow({}, '');
beforeEach(() => {
  askWindows.mockReset();
  folders = new FolderWindow({ A: '1' }, '/gripterm.ico');
});

it.runIf(ON_WINDOWS)('opens at the folder that was named, and brings back the one the person has chosen', async () => {
  askWindows.mockResolvedValue('/other');
  expect(await folders.ask('/work')).toStrictEqual({ folder: '/other', refused: null });
  expect(askWindows.mock.lastCall?.[0]).toMatchObject({ given: { GRIPTERM_NEAR: '/work', GRIPTERM_ICON: '/gripterm.ico', GRIPTERM_TITLE: 'Folder for the new terminal' }, env: { A: '1' } });
});

it.runIf(ON_WINDOWS)('says so when a file is to go there, and what else the person can do with that when it does not open', async () => {
  askWindows.mockResolvedValue(null);
  expect(await folders.ask('/work', true)).toStrictEqual({ folder: null, refused: 'Windows did not open its window for folders. Copy it instead.' });
  expect(askWindows.mock.lastCall?.[0].given).toMatchObject({ GRIPTERM_TITLE: 'Folder for the file' });
});

it.runIf(ON_WINDOWS)('gives the place in front to Gripterm after the choice and before its own window goes. Whether Windows does it is seen in tests/folder-window.test.ts', async () => {
  askWindows.mockResolvedValue('');
  await folders.ask('/work');
  const { words = '' } = askWindows.mock.lastCall?.[0] ?? {};
  const places = ['$answer = [Folders]::Choose(', '::SetForegroundWindow($gripterm.Handle)', '$unseen.Close()'].map((step) => words.indexOf(step));
  expect([places.includes(-1), places]).toStrictEqual([false, places.toSorted((one, other) => one - other)]);
});

it.runIf(ON_WINDOWS)('somebody who thinks better of it has chosen nothing, and nobody complains', async () => {
  askWindows.mockResolvedValue('');
  expect(await folders.ask('/work')).toStrictEqual({ folder: null, refused: null });
});

it.runIf(ON_WINDOWS)('says what to do when Windows does not open it', async () => {
  askWindows.mockResolvedValue(null);
  expect(await folders.ask('/work')).toStrictEqual({ folder: null, refused: 'Windows did not open its window for folders. Write the folder here instead.' });
});

it.runIf(ON_WINDOWS)('there is one at a time: the next question closes the window of the one before, and that is no failure', async () => {
  const closed: string[] = [];
  askWindows.mockImplementation(async ({ given, taken }) => await new Promise((resolve) => {
    taken?.addEventListener('abort', () => { closed.push(given.GRIPTERM_NEAR ?? ''); resolve(null); });
  }));
  const [first, second] = [folders.ask('/one'), folders.ask('/two')];
  expect(await first).toStrictEqual({ folder: null, refused: null });
  expect(closed).toStrictEqual(['/one']);
  folders.close();
  expect(await second).toStrictEqual({ folder: null, refused: null });
});
