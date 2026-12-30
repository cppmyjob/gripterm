import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { opened, withFiles } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const field = (): HTMLTextAreaElement => find('textarea[name=words]') as HTMLTextAreaElement;
/** What stands there, with a stroke where the next letter comes when the keyboard is there. */
const words = (): string => `${field().value.slice(0, field().selectionStart)}${document.activeElement === field() ? '|' : ''}${field().value.slice(field().selectionStart)}`;
const said = (): string | null => root().querySelector('header .unsent')?.textContent ?? null;
const asks = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
const status = (): string | null => root().querySelector('g-new-terminal [role=status]')?.textContent ?? null;
async function say(text: string): Promise<void> {
  field().value = text;
  field().dispatchEvent(new Event('input', { bubbles: true }));
  await page.whenStable();
}
/** The button above the file. The keyboard stays where it is: that is how its lines are known. */
async function fromTheFile(): Promise<void> {
  const button = find('g-file-view header button', 'New terminal');
  if (button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))) button.focus();
  button.click();
  await page.whenStable();
}
async function fromTheMenu(name: string): Promise<void> {
  find('g-file-row button', name).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 9, clientY: 9 }));
  await page.whenStable();
  find('g-file-menu button', 'New terminal with this file').click();
  await page.whenStable();
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1)]);
  await withFiles(recent('a.ts'), recent('my plan.md'));
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

describe('a new terminal for a file', () => {
  it('has its path in the first words, with the lines the person is in, and they go on writing behind it', async () => {
    await opened('a.ts', textFile(at('a.ts'), 'one\ntwo\nthree\n'));
    find('.cm-content').focus();
    EditorView.findFromDOM(find('g-editor'))?.dispatch({ selection: { anchor: 5, head: 9 } });
    await fromTheFile();
    expect(words()).toBe(`${at('a.ts')}:2-3 |`);
    await say(`${field().value}check this`);
    await key('Enter');
    expect(program.deeds.at(-1)).toMatchObject({ kind: 'open', words: `${at('a.ts')}:2-3 check this` });
  });

  it('comes from the menu of the lists too, with the path alone. One with a space in it stands in quotes', async () => {
    await fromTheMenu('my plan.md');
    expect(words()).toBe(`"${at('my plan.md')}" |`);
  });

  it('takes the path behind what is begun, also when the form is there already', async () => {
    await key('KeyN', ALT);
    await say('Compare ');
    await fromTheMenu('a.ts');
    expect(words()).toBe(`Compare ${at('a.ts')} |`);
    await say(`${field().value}with`);
    await press('Cancel');
    await fromTheMenu('my plan.md');
    expect(words()).toBe(`Compare ${at('a.ts')} with "${at('my plan.md')}" |`);
  });

  it('takes the path too when that is given to the terminal while the form lies over it', async () => {
    await key('KeyN', ALT);
    find('g-file-row button', 'a.ts').focus();
    await key('KeyI', ALT);
    expect([words(), program.deeds]).toStrictEqual([`${at('a.ts')} |`, []]);
  });

  it('is no message yet as long as there is nothing but the path', async () => {
    await fromTheMenu('a.ts');
    expect(asks()).toBe(false);
    await press('Cancel');
    expect(said()).toBeNull();
    await key('KeyN', ALT);
    expect(field().value).toBe('');
    await press('Cancel');
    await fromTheMenu('a.ts');
    await say(`${at('a.ts')} check`);
    await press('Cancel');
    expect([said(), asks()]).toStrictEqual(['1 message not sent', true]);
  });

  it('says that the agent does not see what is not saved, as long as the words name that file', async () => {
    await opened('a.ts', textFile(at('a.ts'), 'one\n'));
    EditorView.findFromDOM(find('g-editor'))?.dispatch({ changes: { from: 0, insert: 'new\n' } });
    await page.whenStable();
    await fromTheMenu('my plan.md');
    expect(status()).toBeNull();
    await press('Cancel');
    await fromTheFile();
    expect([words(), status()]).toStrictEqual([`${at('a.ts')} |`, 'This file has changes that are not saved. The agent reads what is on the disk.']);
    // Also with another one behind it.
    await fromTheMenu('my plan.md');
    expect(status()).not.toBeNull();
    await say('check the prices');
    expect(status()).toBeNull();
  });
});
