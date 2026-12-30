import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { click, isText, opened, shown, tell, withFiles, work } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, program, root } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  await openPage();
  await lay([terminal(1)]);
});
afterEach(() => { page.destroy(); });

const inTheText = (): string | undefined => document.activeElement?.closest('.cm-content, .sheet')?.className.split(' ')[0];
/** Presses this button, as the mouse does: that takes the keyboard there. Then it comes to a part of the file, which may only be on its way. */
async function after(button: string): Promise<string | undefined> {
  const pressed = find('g-file-view footer button', button);
  pressed.focus();
  pressed.click();
  return await vi.waitUntil(inTheText, PATIENTLY);
}

describe('a button below a text goes when it is pressed, and the keyboard is in the text again', () => {
  const write = async (words: string): Promise<void> => { EditorView.findFromDOM(find('g-editor'))?.dispatch({ changes: { from: 0, insert: words } }); await page.whenStable(); };
  const DRAFT = { path: at('a.ts'), text: 'mine\n', stamp: 'stamp of old\n', letters: { name: 'utf-8', marked: false } } as const;

  it('what was written is saved, or given up', async () => {
    await withFiles(recent('a.ts'));
    await opened('a.ts', textFile(at('a.ts'), 'one\n'));
    await write('x');
    expect(await after('Undo all')).toBe('cm-content');
    await write('y');
    expect(await after('Save')).toBe('cm-content');
  });

  it('somebody comes for what is not saved: they can save it at once', async () => {
    await tell('drafts', { drafts: [DRAFT] });
    await shown();
    await work();
    await click('header .unsaved');
    await isText(textFile(at('a.ts'), 'one\n'));
    await tell('before', { text: null });
    await vi.waitFor(() => { expect(document.activeElement?.className).toContain('cm-content'); }, PATIENTLY);
  });

  /** No terminal is there, and they come for it. */
  async function alone(): Promise<void> {
    await lay([]);
    await tell('drafts', { drafts: [DRAFT] });
    await shown();
    await click('header .unsaved');
    await isText(textFile(at('a.ts'), 'one\n'));
    await tell('before', { text: null });
    await vi.waitFor(() => { expect(document.activeElement?.className).toContain('cm-content'); }, PATIENTLY);
  }
  const field = (): string => (document.activeElement as HTMLInputElement).name;

  it('beside the form for a new terminal the keys lead from one to the other, and Escape leads back to the form', async () => {
    await alone();
    for (const [code, held] of [['F6', {}], ['KeyN', ALT], ['Escape', {}]] as const) {
      find('.cm-content').focus();
      await key(code, held);
      expect([code, field()]).toStrictEqual([code, 'name']);
    }
  });

  it('there the key for the files puts it away, and a new terminal does not bring it back when that is closed again', async () => {
    await alone();
    await key('KeyF', ALT);
    expect(program.sent.at(-1)).toMatchObject({ kind: 'arrange', files: { open: false } });
    await lay([terminal(1)]);
    await lay([]);
    expect(root().querySelector('g-files')).toBeNull();
  });

  it('so they can when no terminal is there any more. The file is alone then, and goes when it is closed', async () => {
    await alone();
    expect([root().style.getPropertyValue('--files') !== '0px', root().querySelector('g-files nav')]).toStrictEqual([true, null]);
    await click('g-file-view [aria-label="Close the file"]');
    expect(root().querySelector('g-files')).toBeNull();
  });

  it('one of two versions counts', async () => {
    await tell('drafts', { drafts: [DRAFT] });
    await shown();
    await work();
    await click('header .unsaved');
    await isText(textFile(at('a.ts'), 'theirs\n'));
    await tell('before', { text: null });
    expect(await after('Keep mine')).toBe('cm-content');
    await tell('save', { stamp: null, now: textFile(at('a.ts'), 'theirs again\n') });
    expect(await after('Take theirs')).toBe('cm-content');
  });

  it('there is no file any more, and it is said so', async () => {
    await tell('drafts', { drafts: [DRAFT] });
    await shown();
    await click('header .unsaved');
    await tell('file', { isThere: false, file: null, picture: null });
    await tell('before', { text: null });
    expect(await after('Undo all')).toBe('say');
  });
});
