import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../../testing/files';
import { click, opened, tell, text, toRead } from '../../testing/files-page';
import { ALT, find, key, lay, openPage, page, program, root } from '../../testing/open-page';
import { terminal } from '../../testing/pretend-connection';
import { FILE, about, mark, noted, openPlan, say, settled } from '../../testing/remarks';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await toRead(recent('plan.md'), recent('a.ts'));
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const NOTE = about(1, 3, 'The price', 'Why one?');
const field = (): string | undefined => root().querySelector<HTMLTextAreaElement>('g-remark-box textarea')?.value;
const isOpen = (): boolean => root().querySelector('g-remark-box') !== null;
/** The page looks whether the file is still the same, and it is. */
async function looksAgain(): Promise<void> {
  vi.advanceTimersByTime(2000);
  await tell('file', { isThere: true, file: null, picture: null });
}
const closes = (): boolean => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
/** A text with one note, and the keyboard in this line of it. */
async function inTheCode(line: number): Promise<EditorView> {
  await opened('a.ts', textFile(at('a.ts'), 'const sum = 1;\n\nreturn sum;\n'));
  program.say({ kind: 'remarks', files: [{ path: at('a.ts'), remarks: [{ ...about(7, 3, 'sum', 'Is that all?'), lines: ['return sum;'] }] }] });
  await page.whenStable();
  const view = EditorView.findFromDOM(find('g-editor'));
  if (view === null) throw new Error('There is no editor.');
  view.focus();
  view.dispatch({ selection: { anchor: view.state.doc.line(line).from } });
  await settled();
  return view;
}

describe('while somebody writes about a place', () => {
  it('the page may look at the file as often as it likes: what they add to a note stays', async () => {
    await openPlan();
    await noted(NOTE);
    await click('g-document .remark-no', '1');
    await click('g-remark-box button', 'Change');
    await say('Why one? Take the number of');
    await looksAgain();
    expect(field()).toBe('Why one? Take the number of');
    // Somebody else has changed the note itself, and that is another one to write on.
    await noted({ ...NOTE, words: 'Why two?' });
    expect(field()).toBe('Why two?');
  });

  it('the board takes the box away and what stands in it is written down. When they come back no empty one waits for their next words', async () => {
    await openPlan();
    await mark('comes from');
    await key('KeyC', ALT);
    await say('Why?');
    await key('KeyA', ALT);
    await settled();
    expect([isOpen(), program.questions('remark').at(-1)]).toMatchObject([false, { path: FILE, remarks: [{ words: 'Why?' }] }]);
    await key('KeyA', ALT);
    await settled();
    expect([root().querySelector('g-board'), isOpen()]).toStrictEqual([null, false]);
  });

  it('the window does not close over what they have begun, and it does when there is nothing', async () => {
    await openPlan();
    await mark('comes from');
    await key('KeyC', ALT);
    const before = closes();
    await say('Why?');
    expect([before, closes()]).toStrictEqual([true, false]);
    await key('Escape');
    expect(closes()).toBe(true);
  });
});

describe('with the keyboard alone', () => {
  it('the number of a note keeps the keyboard while the page looks at the file', async () => {
    await openPlan();
    await noted(NOTE);
    const number = find('g-document .remark-no');
    number.focus();
    await looksAgain();
    expect([document.activeElement === number, find('g-document .remark-no') === number]).toStrictEqual([true, true]);
  });

  it('the key for a new note opens the one the keyboard is in when nothing is marked, in a text and in a document', async () => {
    const view = await inTheCode(3);
    await key('KeyC', ALT);
    expect(text('g-remark-box p')).toBe('Is that all?');
    await key('Escape');
    view.dispatch({ selection: { anchor: 0 } });
    await key('KeyC', ALT);
    expect([isOpen(), text('.notice')]).toStrictEqual([false, 'Mark the place in the file first. Then you can note something about it.']);
    await openPlan();
    await noted(NOTE);
    find('g-document').focus();
    find('g-document [data-line="2"]').click();
    await key('KeyC', ALT);
    expect(text('g-remark-box p')).toBe('Why one?');
  });
});

describe('a place about which something was noted', () => {
  it('is not marked any more: the next key must not take it away', async () => {
    const view = await inTheCode(1);
    // The browser for tests says only a moment later that nothing is marked any more.
    const write = async (): Promise<void> => { await key('KeyC', ALT); await say('Why?'); await key('Enter'); await settled(); await settled(); };
    const marked = (): readonly number[] => [view.state.selection.main.from, view.state.selection.main.to];
    view.dispatch({ selection: { anchor: 6, head: 9 } });
    await settled();
    // Somebody who takes it back may want to copy it.
    await key('KeyC', ALT);
    await key('Escape');
    expect(marked()).toStrictEqual([6, 9]);
    await write();
    expect([...marked(), root().querySelector('g-noting > button')]).toStrictEqual([9, 9, null]);
    await openPlan();
    await mark('comes from');
    await write();
    expect([document.getSelection()?.isCollapsed, root().querySelector('g-noting > button')]).toStrictEqual([true, null]);
  });
});
