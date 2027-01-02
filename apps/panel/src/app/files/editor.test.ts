import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addBrowserParts } from '../testing/browser-parts';
import { PATIENTLY } from '../testing/patience';
import { Editor, type EditorOptions, indentOf, languageOf } from './editor';

let place: HTMLElement;
let editor: Editor | null = null;
let wrote: string[] = [];
beforeEach(() => {
  addBrowserParts();
  place = document.createElement('div');
  document.body.append(place);
  wrote = [];
});
afterEach(() => {
  editor?.dispose();
  editor = null;
  place.remove();
});

/** Where paths in the text lead has tests of its own. */
const NOBODY = { visit: (): null => null, find: async (): Promise<readonly []> => await Promise.resolve([]), over: () => undefined, pressed: () => undefined };
let files = 0;
function open(over: Partial<EditorOptions> = {}): EditorView {
  files += 1;
  editor = new Editor({ place, path: `C:\\${files}.txt`, name: 'a.txt', text: 'one\ntwo\n', against: null, locked: false, isOwn: false, top: 1, follower: NOBODY, written: (text) => { wrote.push(text); }, moved: () => undefined, remarks: [], looked: () => undefined, isLight: false, ...over });
  const view = EditorView.findFromDOM(place);
  if (view === null) throw new Error('There is no editor.');
  return view;
}
const type = (view: EditorView, text: string): void => { view.dispatch(view.state.replaceSelection(text)); };
const lineOf = (view: EditorView): number => view.state.doc.lineAt(view.state.selection.main.head).number;

describe('writing', () => {
  it('is told letter by letter, and what somebody else has written is not', () => {
    const view = open();
    type(view, 'x');
    editor?.become({ text: 'xone\nTWO\n', against: null, locked: false, isOwn: false });
    expect([wrote, view.state.doc.toString(), lineOf(view)]).toStrictEqual([['xone\ntwo\n'], 'xone\nTWO\n', 1]);
  });

  it('is not possible in a locked file, until it is unlocked', () => {
    const view = open({ locked: true });
    expect(view.state.readOnly).toBe(true);
    editor?.become({ text: 'one\ntwo\n', against: null, locked: false, isOwn: false });
    expect(view.state.readOnly).toBe(false);
  });

  it('what somebody else has written meanwhile cannot be taken back, and what the person has written before it can', () => {
    const view = open();
    type(view, 'x');
    // What is typed comes back as a text that is not saved, and then as one that is.
    for (const isOwn of [true, false]) editor?.become({ text: 'xone\ntwo\n', against: null, locked: false, isOwn });
    editor?.become({ text: 'xone\ntwo\nTHEIRS\n', against: null, locked: false, isOwn: false });
    undo(view);
    expect(view.state.doc.toString()).toBe('one\ntwo\nTHEIRS\n');
  });

  it('what the person has given up themselves can be had again', () => {
    const view = open();
    type(view, 'mine ');
    editor?.become({ text: 'mine one\ntwo\n', against: null, locked: false, isOwn: true });
    editor?.become({ text: 'one\ntwo\n', against: null, locked: false, isOwn: false });
    undo(view);
    expect(view.state.doc.toString()).toBe('mine one\ntwo\n');
  });

  it('whoever comes back to a file can take back what they have written there, unless somebody else has written since', () => {
    const [path, text] = ['C:\\again.txt', 'xone\n'];
    type(open({ path, text: 'one\n' }), 'x');
    editor?.dispose();
    const again = open({ path, text });
    undo(again);
    expect(again.state.doc.toString()).toBe('one\n');
    editor?.dispose();
    const other = open({ path, text: 'something else\n' });
    undo(other);
    expect(other.state.doc.toString()).toBe('something else\n');
  });

  it('and that is remembered of the last twenty files', () => {
    type(open({ path: 'C:\\first.txt', text: 'one\n' }), 'x');
    for (let file = 0; file < 20; file += 1) { editor?.dispose(); open(); }
    editor?.dispose();
    const first = open({ path: 'C:\\first.txt', text: 'xone\n' });
    undo(first);
    expect(first.state.doc.toString()).toBe('xone\n');
  });
});

describe('what has changed', () => {
  it('stands in the text, and one place can be put back', () => {
    const same = 'same\n'.repeat(20);
    const view = open({ text: `new\n${same}last\n`, against: `old\n${same}LAST\n` });
    expect(place.querySelectorAll('.cm-deletedChunk')).toHaveLength(2);
    expect(place.querySelector('.cm-collapsedLines')?.textContent).toMatch(/\d+ unchanged lines/u);
    const [button] = [...place.querySelectorAll<HTMLButtonElement>('button')].filter((one) => one.textContent === 'Put back' && one.hidden === false);
    button?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(view.state.doc.toString()).toBe(`old\n${same}last\n`);
    expect(wrote).toHaveLength(1);
    editor?.become({ text: `old\n${same}last\n`, against: null, locked: false, isOwn: false });
    expect(place.querySelector('.cm-deletedChunk')).toBeNull();
  });

  it('nothing is put back in a file that is locked', () => {
    const view = open({ text: 'new\n', against: 'old\n', locked: true });
    place.querySelector('button')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    for (const button of place.querySelectorAll('button')) button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect([view.state.doc.toString(), wrote]).toStrictEqual(['new\n', []]);
    editor?.become({ text: 'newer\n', against: 'old\n', locked: true, isOwn: false });
    expect(view.state.doc.toString()).toBe('newer\n');
  });
});

describe('the place in the text', () => {
  it('a line somebody has named takes the cursor, also when there are fewer. The keyboard stays where it is', () => {
    const view = open({ text: 'one\ntwo\nthree' });
    editor?.goTo(2);
    expect([lineOf(view), view.hasFocus]).toStrictEqual([2, false]);
    editor?.goTo(99);
    expect(lineOf(view)).toBe(3);
  });

  it('is the line of the cursor, or those that are marked, while the keyboard is there. A line in which nothing is marked yet does not count', () => {
    const view = open({ text: 'one\ntwo\nthree\nfour\n' });
    const marked = (anchor: number, head = anchor): readonly number[] | null | undefined => { view.dispatch({ selection: { anchor, head } }); return editor?.lines(); };
    expect(marked(5)).toBeNull();
    view.focus();
    expect([marked(5), marked(5, 9), marked(9, 5), marked(4, 8)]).toStrictEqual([[2, 2], [2, 3], [2, 3], [2, 2]]);
  });

  it('is told when somebody scrolls', () => {
    const moved = vi.fn();
    const view = open({ top: 2, moved });
    view.scrollDOM.dispatchEvent(new Event('scroll'));
    expect(moved).toHaveBeenCalledWith(1);
  });
});

it('a language is known by the ending, also some the library does not know', () => {
  expect(['a.ts', 'shop.csproj', 'page.cshtml', '.env.local', 'data.jsonl', 'README.md', 'nobody.knows'].map((name) => languageOf(name)?.name ?? null)).toStrictEqual(['TypeScript', 'XML', 'HTML', 'Properties files', 'JSON', 'Markdown', null]);
});

it('a new line is indented like the ones that are there', () => {
  expect([indentOf('a\n\tb'), indentOf('a\n    b'), indentOf('a\nb')]).toStrictEqual(['\t', '    ', '  ']);
});

it('the colours come a little later, and not when the file is closed meanwhile', async () => {
  open({ name: 'a.json', text: '{ "a": 1 }' });
  await vi.waitFor(() => { expect(place.querySelectorAll('.cm-line span').length).toBeGreaterThan(0); }, PATIENTLY);
  editor?.dispose();
  open({ name: 'a.py', text: 'def a(): pass' });
  editor?.dispose();
  editor = null;
  await languageOf('a.py')?.load();
  expect(place.childElementCount).toBe(0);
});

it('draws by itself for dark paper or for light, and the person stays where they are when that changes', () => {
  const view = open({ isLight: true });
  const isDark = (): boolean => view.state.facet(EditorView.darkTheme);
  const before = isDark();
  editor?.goTo(2);
  editor?.dress(false);
  expect([before, isDark(), lineOf(view)]).toStrictEqual([false, true, 2]);
});
