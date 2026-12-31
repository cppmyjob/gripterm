import { afterEach, beforeEach, expect, it } from 'vitest';
import { system } from '../look/this-system';
import { SHOP, folder } from '../testing/files';
import { click, shown, tell, text, wordsIn, work } from '../testing/files-page';
import { find, key, lay, openPage, page, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  await openPage();
  await lay([terminal(1)], { system: 'mac' });
});
afterEach(() => {
  page.destroy();
  system.set('windows');
});

it('on a Mac a file goes to the Trash, and Cmd belongs to the key: without it that one takes back a letter', async () => {
  await shown();
  await work([], { folders: [folder({})] });
  await click('[role=tab]', 'All files');
  await tell('folders', { folders: [{ path: SHOP, entries: [{ name: 'a.ts', isFolder: false, isIgnored: false, isRepository: false }], inAll: 1, trouble: null }] });
  const row = (): HTMLElement => find('g-all-files li button', 'a.ts');
  row().focus();
  await key('Backspace');
  expect(root().querySelector('[role=alertdialog]')).toBeNull();
  await key('Backspace', { metaKey: true });
  expect(text('[role=alertdialog]')).toBe('Move “a.ts” to the Trash? Move it Keep it');
  await click('[role=alertdialog] button', 'Keep it');
  row().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await page.whenStable();
  expect([...root().querySelectorAll('g-file-menu button')].map(wordsIn).filter((words) => /Rename|Move|Put/u.test(words))).toStrictEqual(['Rename fn F2', 'Move to the Trash \u2318\u232B', 'Put the path into the terminal \u2303\u2318I']);
});
