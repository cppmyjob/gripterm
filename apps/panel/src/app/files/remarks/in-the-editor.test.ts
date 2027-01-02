import { EditorView } from '@codemirror/view';
import type { Remark } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../../testing/files';
import { appears, opened, text, withFiles } from '../../testing/files-page';
import { ALT, find, key, lay, openPage, page, program, root } from '../../testing/open-page';
import { terminal } from '../../testing/pretend-connection';
import { about, say, settled } from '../../testing/remarks';
import { Sheets } from '../sheets';
import { markedOn } from './in-the-editor';

const CODE = ['const sum = 1;', '', 'return sum - sum;', ''];
const FILE = at('a.ts');

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1)]);
  await withFiles(recent('a.ts'));
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

/** `before` is what stood there at the last commit. */
const open = async (before: string | null = null): Promise<void> => { await opened('a.ts', textFile(FILE, CODE.join('\n')), before); };
const view = (): EditorView => { const found = EditorView.findFromDOM(find('g-editor')); if (found === null) throw new Error('There is no editor.'); return found; };
async function choose(from: number, to: number): Promise<void> {
  view().focus();
  view().dispatch({ selection: { anchor: from, head: to } });
  // The browser for tests says only a moment later that something else is marked.
  await settled();
  await settled();
}
/** About these words in this line, as it is in the code above or as it was before. */
const note = (id: number, line: number, quote: string, was = CODE[line - 1] ?? ''): Remark => ({ ...about(id, line, quote, `${quote}?`), lines: [was] });
const noted = async (...remarks: readonly Remark[]): Promise<void> => { program.say({ kind: 'remarks', files: [{ path: FILE, remarks }] }); await page.whenStable(); };
/** The words with a line below them, and the numbers beside their lines. */
const drawn = (): readonly unknown[] => [[...root().querySelectorAll('.cm-remark')].map((one) => one.textContent), [...root().querySelectorAll('.cm-remarks .remark-no')].map((one) => `${one.className.replace('remark-no', '')}${one.textContent}`.trim())];

describe('something to say about a place in a text', () => {
  it('is written beside what is marked, and knows which of two same words that is. Nothing of the file is another one for it', async () => {
    await open();
    const end = CODE.join('\n').lastIndexOf('sum');
    await choose(end + 3, end);
    expect(text('g-noting')).toBe('Note Alt+C');
    await key('KeyC', ALT);
    await say('Is that zero?');
    await key('Enter');
    expect(program.questions('remark')).toStrictEqual([{ kind: 'remark', path: FILE, remarks: [{ id: expect.any(Number) as number, from: 3, to: 3, lines: ['return sum - sum;'], quote: 'sum', skips: 1, words: 'Is that zero?' }] }]);
    expect([drawn(), find('.cm-remark').title, view().state.doc.toString(), text('g-file-view footer')]).toStrictEqual([[['sum'], ['1']], 'Is that zero?', CODE.join('\n'), expect.not.stringContaining('Not saved')]);
    expect(find('.cm-remark').previousSibling?.textContent).toMatch(/ sum - $/u);
  });

  it('may be about several lines. Blanks at its ends are none of it, and blanks alone are nothing', async () => {
    await open();
    await choose(6, CODE.join('\n').indexOf(' sum - sum'));
    await key('KeyC', ALT);
    await say('Why?');
    await key('Enter');
    expect(program.questions('remark').at(-1)?.remarks).toMatchObject([{ from: 1, to: 3, lines: CODE.slice(0, 3), quote: 'sum = 1;\n\nreturn' }]);
    await choose(14, 16);
    await key('KeyC', ALT);
    expect([text('.notice'), root().querySelector('g-remark-box')]).toStrictEqual(['Mark the place in the file first. Then you can note something about it.', null]);
  });
});

describe('notes in a text', () => {
  it('have their numbers at the edge, two of one line beside each other, and one without a place where its line was', async () => {
    await open();
    await noted(note(1, 3, 'return'), note(2, 3, 'sum'), note(3, 1, 'gone', 'let sum;'), note(4, 40, 'far', 'x'));
    expect(drawn()).toStrictEqual([['return', 'sum'], ['changed1', '2', '3', 'changed4']]);
    find('.cm-remarks .remark-no', '3').click();
    await page.whenStable();
    expect(text('g-remark-box p')).toBe('sum?');
  });

  it('go with their words while the person writes, and what was marked in a document is found without its signs, or is all of those lines', async () => {
    await open();
    await noted(note(1, 3, 'sum - sum;'), note(2, 1, '**const** sum'));
    view().dispatch({ changes: { from: 0, insert: '\n\n' } });
    const now = drawn();
    await page.whenStable();
    expect([now, drawn(), text('g-file-view footer')]).toStrictEqual([...Array.from({ length: 2 }, () => [['const sum = 1;', 'sum - sum;'], ['1', '2']]), expect.stringContaining('2 notes, not sent yet Not saved yet.')]);
  });

  it('are in the changes too, and in no text of an earlier time', async () => {
    await open('const sum = 2;\n');
    await noted(note(1, 1, 'sum'));
    expect([find('.modes [aria-pressed=true]').textContent, drawn()]).toStrictEqual(['Changes', [['sum'], ['1']]]);
    await page.debugElement.injector.get(Sheets).openPast(FILE, 'the first commit', async () => await Promise.resolve({ file: textFile(FILE, CODE.join('\n')), before: null }));
    await appears('g-file-view header p', 'the first commit');
    await choose(6, 9);
    await key('KeyC', ALT);
    expect([drawn(), root().querySelector('g-noting > *'), root().querySelector('.noted, .notice')]).toStrictEqual([[[], []], null, null]);
  });
});

it('the button for it stands behind the last row of what is marked, and what is written lies below that row, where it begins', () => {
  const place = document.body.appendChild(document.createElement('div'));
  const alone = new EditorView({ doc: CODE.join('\n'), parent: place });
  // Each row is as high as twenty points, and each sign ten points wide.
  vi.spyOn(alone, 'coordsAtPos').mockImplementation((sign) => { const { number, from } = alone.state.doc.lineAt(sign); return new DOMRect((sign - from) * 10, (number - 1) * 20, 0, 18); });
  alone.focus();
  const where = (from: number, to: number): unknown => {
    alone.dispatch({ selection: { anchor: from, head: to } });
    const { beside, free } = markedOn(alone) ?? { beside: new DOMRect(), free: 0 };
    return [beside.left, beside.top, beside.height, free];
  };
  const end = CODE.join('\n').indexOf('return') + 'return'.length;
  expect([where(6, 9), where(6, end)]).toStrictEqual([[60, 0, 18, 140], [0, 40, 18, 170]]);
  alone.destroy();
  place.remove();
});
