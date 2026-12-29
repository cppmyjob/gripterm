import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { at, folder, recent, textFile } from '../testing/files';
import { appears, click, isText, opened, shown, tell, work } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const CODE = textFile(at('a.ts'), 'one\ntwo\nthree\nfour\n');
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1)]);
  await shown();
  await work([recent('a.ts'), recent('my notes.md')]);
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const put = async (): Promise<unknown> => { await key('KeyI', ALT); return (program.deeds.at(-1) as { readonly text: string } | undefined)?.text; };
const mark = (anchor: number, head = anchor): void => { EditorView.findFromDOM(find('g-editor'))?.dispatch({ selection: { anchor, head } }); };

it('the path gets the line of the cursor, or the lines that are marked, while the keyboard is in the text. From the list it is the path alone', async () => {
  await opened('a.ts', CODE);
  mark(5);
  find('g-file-row button', 'a.ts').focus();
  expect(await put()).toBe(at('a.ts'));
  find('.cm-content').focus();
  expect(await put()).toBe(`${at('a.ts')}:2`);
  find('.cm-content').focus();
  mark(5, 15);
  expect(await put()).toBe(`${at('a.ts')}:2-4`);
});

it('a path with a space stands in quotes with its line, and a document that is read tells the line of a piece', async () => {
  await press('my notes.md');
  await isText(textFile(at('my notes.md'), '# One\n\ntwo\n'));
  await tell('before', { text: null });
  await click('.modes button', 'Read');
  await appears('g-document p', 'two');
  find('g-document').focus();
  expect(await put()).toBe(`"${at('my notes.md')}"`);
  find('g-document').focus();
  await click('g-document p');
  expect(await put()).toBe(`"${at('my notes.md')}:3"`);
});

it('what is not saved has other lines on the disk, and so has what a commit has left. Then it is the path alone', async () => {
  await opened('a.ts', CODE);
  EditorView.findFromDOM(find('g-editor'))?.dispatch({ changes: { from: 0, insert: 'new\n' } });
  await page.whenStable();
  find('.cm-content').focus();
  expect(await put()).toBe(at('a.ts'));
  await click('[role=tab]', 'Git');
  await work([], { folders: [folder({ changed: [{ path: at('gone.ts'), mark: 'gone' }], changedInAll: 1 })] });
  await press('gone.ts');
  await tell('before', { text: 'old\n' });
  await appears('.cm-content', 'old');
  find('.cm-content').focus();
  expect(await put()).toBe(at('gone.ts'));
});
