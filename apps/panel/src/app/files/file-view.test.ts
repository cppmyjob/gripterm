import { TestBed } from '@angular/core/testing';
import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOP, at, folder, recent, textFile } from '../testing/files';
import { appears, click, isText, opened, shown, tell, text, toRead, withFiles, work } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { find, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { terminal } from '../testing/pretend-connection';
import { FileEditor } from './file-editor';

const CTRL = { ctrlKey: true };
const HERE = { machine: 'home', number: 1 };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1), terminal(2)]);
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const editor = (): HTMLElement => find('.cm-content');

it('an editor that comes when its file is not in front any more is not made', async () => {
  const late = TestBed.createComponent(FileEditor);
  for (const [name, value] of Object.entries({ path: at('a.ts'), text: 'one', against: null, locked: false, isOwn: false })) late.componentRef.setInput(name, value);
  late.detectChanges();
  const place = late.nativeElement as HTMLElement;
  late.destroy();
  await import('./editor');
  await new Promise((resolve) => { setTimeout(resolve); });
  expect(place.childElementCount).toBe(0);
});

describe('a file', () => {
  it('stands under the list with its place, and code shows its changes first', async () => {
    await withFiles(recent('src/a.ts', { mark: 'changed' }));
    await press('a.ts');
    expect(text('g-file-view')).toContain('a.ts src New terminal ⤢ ✕ Reading…');
    await isText(textFile(at('src/a.ts'), 'new\n'));
    await tell('before', { text: 'old\n' });
    await appears('.cm-deletedChunk', 'old');
    expect(find('.modes [aria-pressed=true]').textContent).toBe('Changes');
    await click('.modes button', 'Edit');
    expect(root().querySelectorAll('.cm-deletedChunk')).toHaveLength(0);
    expect(text('g-works-in')).toContain(SHOP.split('\\').at(-1));
  });

  it('is written in and saved with a key, and the window says meanwhile that something is not saved', async () => {
    await withFiles(recent('a.ts'));
    await opened('a.ts', textFile(at('a.ts'), 'one'));
    editor().focus();
    const view = EditorView.findFromDOM(find('g-editor'));
    view?.dispatch({ changes: { from: 0, insert: 'x' } });
    await page.whenStable();
    expect([text('header .unsaved'), text('g-file-view footer p')]).toStrictEqual(['1 not saved', 'Not saved yet.']);
    expect((find('select') as HTMLSelectElement).disabled).toBe(true);
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    const saves = await key('KeyS', CTRL);
    expect([saves.defaultPrevented, program.questions('save').at(-1)?.text]).toStrictEqual([true, 'xone']);
    await tell('save', { stamp: '2', now: null });
    expect(text('g-file-view footer p')).toBe('Saved.');
    expect(root().querySelector('header .unsaved')).toBeNull();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  });

  it('what was given up with "Undo all" can be had again with a key, and what the agent has written cannot be taken away with it', async () => {
    await withFiles(recent('a.ts'));
    await opened('a.ts', textFile(at('a.ts'), 'one\n'));
    const view = EditorView.findFromDOM(find('g-editor'));
    view?.dispatch({ changes: { from: 0, insert: 'mine ' } });
    await page.whenStable();
    await press('Undo all');
    expect(view?.state.doc.toString()).toBe('one\n');
    if (view) undo(view);
    await page.whenStable();
    expect([view?.state.doc.toString(), text('g-file-view footer p')]).toStrictEqual(['mine one\n', 'Not saved yet.']);
  });

  it('can be saved and taken back with a press too, and its place is kept', async () => {
    await withFiles(recent('a.ts'));
    await opened('a.ts', textFile(at('a.ts'), 'one\n'.repeat(50)), 'one\n'.repeat(49));
    const write = async (words: string): Promise<void> => { EditorView.findFromDOM(find('g-editor'))?.dispatch({ changes: { from: 0, insert: words } }); await page.whenStable(); };
    await write('x');
    await press('Undo all');
    expect([editor().textContent.startsWith('one'), root().querySelector('header .unsaved')]).toStrictEqual([true, null]);
    await write('y');
    await press('Save');
    expect(program.questions('save').at(-1)?.text.slice(0, 4)).toBe('yone');
    find('.cm-scroller').dispatchEvent(new Event('scroll'));
    await click('.modes button', 'Edit');
    expect(editor().textContent).toContain('yone');
  });

  it('Escape closes the search in it first, then the file, and leads back to the terminal', async () => {
    await withFiles(recent('a.ts'));
    await opened('a.ts', textFile(at('a.ts'), 'one'));
    editor().focus();
    await key('KeyF', CTRL);
    expect(root().querySelector('.cm-search')).not.toBeNull();
    await key('Escape');
    expect([root().querySelector('.cm-search'), root().querySelector('g-file-view') !== null]).toStrictEqual([null, true]);
    await key('Escape');
    expect([root().querySelector('g-file-view'), inTheTerminal(), program.deeds]).toStrictEqual([null, true, []]);
  });

  it('of an old program says in which letters it is read, and can be read in others', async () => {
    await withFiles(recent('old.vb'));
    await opened('old.vb', textFile(at('old.vb'), 'x', { letters: { name: 'windows-1251', marked: false }, guessed: true }));
    const letters = find('select') as HTMLSelectElement;
    expect([text('g-file-view label').startsWith('Letters, a guess:'), letters.value]).toStrictEqual([true, 'windows-1251']);
    letters.value = 'ibm866';
    letters.dispatchEvent(new Event('change', { bubbles: true }));
    expect(program.questions('file').at(-1)?.letters).toBe('ibm866');
  });

  it('that is locked, or that differs only where nobody sees it, says so', async () => {
    await shown();
    await work([recent('a.ts'), recent('b.ts')], { folders: [folder({ changed: [{ path: at('a.ts'), mark: 'changed' }, { path: at('b.ts'), mark: 'new' }] })] });
    await opened('a.ts', textFile(at('a.ts'), 'one'), 'one');
    expect(text('g-file-view footer p')).toBe('Git sees a change, and the text is the same: the ends of its lines may differ, or its letters.');
    await opened('b.ts', textFile(at('b.ts'), 'one'));
    expect(text('g-file-view footer p')).toBe('new, git does not know it yet');
    vi.advanceTimersByTime(2000);
    await isText(textFile(at('b.ts'), 'two', { locked: 'This file is locked against writing.' }));
    expect(text('g-file-view footer p')).toBe('This file is locked against writing.');
  });

  it('a picture is shown as one', async () => {
    await withFiles(recent('logo.png'));
    await press('logo.png');
    await tell('file', { isThere: true, file: null, picture: { type: 'image/png', data: 'AAAA', stamp: '1' } });
    expect((find('g-file-view img') as HTMLImageElement).src).toBe('data:image/png;base64,AAAA');
    await click('[aria-label="Close the file"]');
    expect([root().querySelector('g-file-view'), inTheTerminal()]).toStrictEqual([null, true]);
  });
});

describe('a document', () => {
  const PLAN = at('docs/plan.md');
  const TEXT = '# Plan\n\n- [ ] one\n\nSee [the cart](../src/cart.ts#L7), `src/a.ts:3` and `nothing.ts`. ![the cart](cart.png)\n';
  const ways = (): readonly (string | null)[] => [...root().querySelectorAll('.modes button')].map((way) => (way.getAttribute('aria-pressed') === 'true' ? `[${way.textContent}]` : way.textContent));
  async function plan(): Promise<void> {
    await toRead(recent('docs/plan.md'));
    await press('plan.md');
    await isText(textFile(PLAN, TEXT));
    await appears('g-document h1', 'Plan');
  }

  it('opens like any other file, and one press shows it as it is meant to be read. The buttons stay where they are', async () => {
    await withFiles(recent('docs/plan.md', { mark: 'changed' }));
    await press('plan.md');
    await isText(textFile(PLAN, TEXT));
    await tell('before', { text: '# Old\n' });
    await appears('.cm-deletedChunk', '# Old');
    expect(ways()).toStrictEqual(['Read', '[Changes]', 'Edit']);
    await click('.modes button', 'Read');
    await appears('g-document h1', 'Plan');
    expect(ways()).toStrictEqual(['[Read]', 'Changes', 'Edit']);
    await click('.modes button', 'Edit');
    await appears('.cm-content', '- [ ] one');
    expect(ways()).toStrictEqual(['Read', 'Changes', '[Edit]']);
  });

  it('is there to be read at once when the person has wanted that the last time, and a box in it is saved in the file', async () => {
    await plan();
    expect(ways()).toStrictEqual(['[Read]', 'Edit']);
    await click('g-document input');
    expect(program.questions('save').at(-1)).toMatchObject({ path: PLAN, text: TEXT.replace('[ ]', '[x]') });
    await tell('save', { stamp: '2', now: null });
    await vi.waitFor(() => { expect((find('g-document input') as HTMLInputElement).checked).toBe(true); }, PATIENTLY);
    await tell('before', { text: null });
    await click('.modes button', 'Edit');
    await appears('.cm-content', '- [x] one');
  });

  it('shows its pictures, and keeps them when it is drawn anew', async () => {
    await plan();
    expect(program.questions('picture')).toStrictEqual([{ kind: 'picture', document: PLAN, address: 'cart.png' }]);
    await tell('picture', { picture: { type: 'image/png', data: 'AAAA', stamp: '1' } });
    expect((find('g-document img') as HTMLImageElement).src).toBe('data:image/png;base64,AAAA');
    vi.advanceTimersByTime(2000);
    await isText(textFile(PLAN, TEXT.replace('# Plan', '# Another')));
    await appears('g-document h1', 'Another');
    expect((find('g-document img') as HTMLImageElement).src).toBe('data:image/png;base64,AAAA');
    await tell('picture', 'There is no such picture beside this document.');
    expect(root().querySelector('g-document img')).not.toBeNull();
  });

  it('leads to the files it names. When there are several the person says which', async () => {
    await plan();
    expect(program.questions('find').at(-1)).toStrictEqual({ kind: 'find', terminal: HERE, document: PLAN, words: ['src/a.ts', 'nothing.ts'], everywhere: false });
    await tell('find', { files: [[at('src/a.ts'), 'C:\\api\\src\\a.ts'], []] });
    expect([...root().querySelectorAll('g-document .link code')].map(({ textContent }) => textContent)).toStrictEqual(['src/a.ts:3']);
    await click('g-document .link', 'src/a.ts:3');
    expect(text('g-which-file')).toBe('Which “src/a.ts:3”? a.ts C:\\work\\shop\\src a.ts C:\\api\\src');
    expect(document.activeElement).toBe(find('g-which-file button'));
    await key('Escape');
    expect([root().querySelector('g-which-file section'), root().querySelector('g-document') !== null]).toStrictEqual([null, true]);
    await click('g-document .link', 'src/a.ts:3');
    await click('g-which-file button', 'api');
    expect([root().querySelector('g-which-file section'), text('g-file-view h3'), program.questions('file').at(-1)?.path]).toStrictEqual([null, 'a.ts', 'C:\\api\\src\\a.ts']);
  });

  it('a link to one file opens it at its line, and one to none says so', async () => {
    await plan();
    await tell('find', { files: [[], []] });
    await click('g-document .link', 'the cart');
    expect(program.questions('find').at(-1)?.words).toStrictEqual(['../src/cart.ts']);
    await tell('find', { files: [[]] });
    expect(text('g-which-file')).toBe('There is no file “../src/cart.ts” here. Close');
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    await page.whenStable();
    expect(root().querySelector('g-which-file section')).toBeNull();
    await click('g-document .link', 'the cart');
    await tell('find', { files: [[]] });
    await click('g-which-file button', 'Close');
    await click('g-document .link', 'the cart');
    await tell('find', { files: [[at('src/cart.ts')]] });
    await isText(textFile(at('src/cart.ts'), 'one\n'.repeat(9)));
    await tell('before', { text: null });
    await appears('.cm-content');
    await vi.waitFor(() => { expect(document.activeElement).toBe(editor()); }, PATIENTLY);
    const { state } = EditorView.findFromDOM(find('g-editor')) ?? {};
    expect([text('g-file-view h3'), state?.doc.lineAt(state.selection.main.head).number]).toStrictEqual(['cart.ts', 7]);
  });

  it('one that leads to a file nobody can read has the keyboard go there too, so Escape leaves it', async () => {
    await plan();
    await tell('find', { files: [[], []] });
    await click('g-document .link', 'the cart');
    await tell('find', { files: [[at('src/cart.ts')]] });
    await tell('file', 'This file is too large.');
    expect(document.activeElement?.textContent).toBe('This file is too large.');
    await key('Escape');
    expect([root().querySelector('g-file-view h3'), inTheTerminal()]).toStrictEqual([null, true]);
  });

  it('a page of the web is for the browser of the person', async () => {
    await toRead(recent('docs/plan.md'));
    await press('plan.md');
    await isText(textFile(PLAN, 'See https://example.com/a'));
    (await appears('g-document .link')).click();
    expect(program.questions('elsewhere')).toStrictEqual([{ kind: 'elsewhere', what: 'browser', path: 'https://example.com/a', line: null }]);
  });

  it('is left and found again at the same place, and a line that is named is gone to', async () => {
    const shows = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    const seen = (): unknown => [(shows.mock.contexts.at(-1) as HTMLElement).textContent, shows.mock.calls.at(-1)];
    await plan();
    expect(shows).not.toHaveBeenCalled();
    const [heading, list] = [find('g-document h1'), find('g-document ul')];
    for (const [block, top] of [[heading, -150], [list, -50], [find('g-document p'), 50]] as const) vi.spyOn(block, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 9, 9));
    find('g-document').dispatchEvent(new Event('scroll'));
    await click('[aria-label="Close the file"]');
    await plan();
    expect(seen()).toStrictEqual([expect.stringContaining('one'), [{ block: 'start' }]]);
    await click('g-document .link', 'the cart');
    await tell('find', { files: [[PLAN]] });
    await vi.waitFor(() => { expect(seen()).toStrictEqual([expect.stringContaining('See the cart'), [{ block: 'center' }]]); }, PATIENTLY);
    await click('[aria-label="Close the file"]');
    shows.mockRestore();
  });
});

describe('two have written into one file', () => {
  const draft = (stamp: string | null) => ({ path: at('a.ts'), text: 'mine\n', stamp, letters: { name: 'utf-8', marked: false } } as const);

  it('both texts are there at once, and the person says which counts', async () => {
    await tell('drafts', { drafts: [draft('stamp of old\n')] });
    await shown();
    await work();
    await click('header .unsaved');
    await isText(textFile(at('a.ts'), 'theirs\n'));
    await tell('before', { text: null });
    await vi.waitFor(() => { expect(root().querySelector('.cm-deletedChunk')?.textContent).toContain('theirs'); }, PATIENTLY);
    expect([editor().textContent, text('g-file-view [role=alert]')]).toStrictEqual([expect.stringContaining('mine') as string, 'Somebody else has written into this file meanwhile. What differs between theirs and yours is shown above.']);
    await press('Keep mine');
    expect(program.questions('save').at(-1)).toMatchObject({ text: 'mine\n', stamp: 'stamp of theirs\n' });
    await tell('save', { stamp: null, now: textFile(at('a.ts'), 'theirs again\n') });
    await press('Take theirs');
    expect(editor().textContent).toContain('theirs again');
  });

  it('a file that is gone can be made again of what was written', async () => {
    await tell('drafts', { drafts: [draft('stamp of old\n')] });
    await shown();
    await click('header .unsaved');
    await tell('file', { isThere: false, file: null, picture: null });
    await tell('before', { text: null });
    expect(text('g-file-view [role=alert]')).toContain('What you have written is still here.');
    await press('Undo all');
    expect(text('g-file-view .say')).toBe('This file is not there any more.');
  });
});
