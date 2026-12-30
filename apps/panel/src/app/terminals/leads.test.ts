import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { appears, click, isText, opened, shown, tell, text, withFiles } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';
import { Leads } from './leads';
import type { Pointed } from './pointing';

const HERE = { machine: 'home', number: 1 };
const SPOT = { x: 30, y: 40 };

let leads: Leads;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1), terminal(2)]);
  leads = page.debugElement.injector.get(Leads);
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const words = (written: string, over: Partial<Pointed> = {}): Pointed => ({ words: written, line: null, files: [], addresses: [], ...over });
const asked = (): unknown => { const { words: wanted, everywhere } = program.questions('find').at(-1) ?? {}; return [wanted, everywhere]; };
/** What has to be thought about first is done. */
const settled = async (): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
async function hover(pointed: Pointed | null, ...files: readonly (readonly string[])[]): Promise<string> {
  void leads.point(pointed);
  for (const found of files) await tell('find', { files: [found] });
  await settled();
  return text(':scope > footer');
}
async function follow(pointed: Pointed): Promise<void> {
  // The press itself, wherever the words are.
  find('g-screen-view .xterm').dispatchEvent(new MouseEvent('mousedown', { ctrlKey: true, bubbles: true, cancelable: true }));
  void leads.follow(pointed, SPOT);
  await settled();
}
const CODE = words('src/a.ts', { line: 3, files: [at('src/a.ts')] });
/** Goes to the third line of that file, and it has come. */
async function followed(): Promise<EditorView | null> {
  await follow(CODE);
  await isText(textFile(at('src/a.ts'), 'one\ntwo\nthree\n'));
  await tell('before', { text: null });
  await appears('.cm-content', 'three');
  return EditorView.findFromDOM(find('g-editor'));
}
const lineIn = (view: EditorView | null): number | undefined => view?.state.doc.lineAt(view.state.selection.main.head).number;
const isOpen = (): boolean => root().querySelector('g-file-view h3') !== null;

describe('while the mouse is over it the person reads where it leads', () => {
  it('a file, with its line, and one that has to be looked for', async () => {
    expect(await hover(words('src/a.ts', { line: 12, files: [at('src/a.ts')] }))).toContain(`Ctrl+click opens ${at('src/a.ts')}, line 12`);
    expect(await hover(words('a.ts', { files: [at('a.ts')] }))).toContain('Ctrl+click looks for “a.ts” among all files');
    expect(await hover(words('src/b.ts'))).toContain('Ctrl+click looks for “src/b.ts” among all files');
    expect(await hover(words('src/a.ts', { files: [at('src/a.ts'), 'C:\\api\\src\\a.ts'] }))).toContain('Ctrl+click shows 2 places that may be meant');
    expect(await hover(null)).toContain('go to');
  });

  it('an address of the web, one in the folder of the agent, and one that is of no use here', async () => {
    expect(await hover(words('the change', { addresses: ['https://example.com/12'] }))).toContain('Ctrl+click opens https://example.com/12');
    expect(await hover(words('the plan', { addresses: ['docs/plan.md#L3'] }), [at('docs/plan.md')])).toContain(`Ctrl+click opens ${at('docs/plan.md')}, line 3`);
    expect(asked()).toStrictEqual([['docs/plan.md'], false]);
    expect(await hover(words('it', { addresses: ['vscode://file/a.ts'] }))).toContain('There is no file here: vscode://file/a.ts');
  });

  it('nothing is said of what the mouse has left before the answer came', async () => {
    void leads.point(words('the plan', { addresses: ['docs/plan.md'] }));
    await hover(null);
    await tell('find', { files: [[at('docs/plan.md')]] });
    expect(leads.over()).toBeNull();
  });
});

describe('a press goes there', () => {
  it('a file opens beside the terminal at its line, and the person goes on writing to the agent, wherever the keyboard was', async () => {
    await withFiles(recent('b.ts'));
    await opened('b.ts', textFile(at('b.ts'), 'one'));
    find('g-file-view .cm-content').focus();
    expect(inTheTerminal()).toBe(false);
    await follow(CODE);
    expect([program.questions('find'), text('g-file-view h3'), inTheTerminal()]).toStrictEqual([[], 'a.ts', true]);
    expect([lineIn(await followed()), inTheTerminal()]).toStrictEqual([3, true]);
  });

  it('goes to the line once. Whoever comes back to the terminal, or opens the files again, writes to the agent and finds the file as they have left it', async () => {
    await withFiles();
    (await followed())?.dispatch({ selection: { anchor: 0 } });
    const again = async (): Promise<unknown> => { await appears('.cm-content', 'three'); return [lineIn(EditorView.findFromDOM(find('g-editor'))), inTheTerminal()]; };
    for (const place of ['Digit2', 'Digit1']) await key(place, ALT);
    expect(await again()).toStrictEqual([1, true]);
    for (const open of [false, true]) await shown(open);
    expect(await again()).toStrictEqual([1, true]);
    // The same line is another wish.
    expect(lineIn(await followed())).toBe(3);
  });

  it('Escape takes that file away and the agent hears nothing of it, however long the key is held. The next one is for the agent', async () => {
    await withFiles();
    await followed();
    program.forget();
    expect(await hover(CODE)).toBe('Esc closes the file');
    await key('Escape');
    await key('Escape', { repeat: true });
    expect([isOpen(), inTheTerminal(), program.deeds, text(':scope > footer')]).toStrictEqual([false, true, [], `Ctrl+click opens ${at('src/a.ts')}, line 3`]);
    await key('Escape');
    expect(program.deeds).toStrictEqual([{ kind: 'type', terminal: HERE, text: '\u001B' }]);
  });

  it.each([
    ['has written something to the agent', async (): Promise<void> => { await key('KeyA'); }],
    ['was at another terminal', async (): Promise<void> => { for (const place of ['Digit2', 'Digit1']) await key(place, ALT); }],
    ['has put the files away', async (): Promise<void> => { await shown(false); }],
    ['has opened another file', async (): Promise<void> => { await press('b.ts'); await key('Escape'); }],
    ['has closed it and opened it again from the list', async (): Promise<void> => { await key('Escape'); await press('a.ts'); find('.xterm-helper-textarea').focus(); await page.whenStable(); }],
  ])('Escape is for the agent at once when the person %s', async (_what, does) => {
    await withFiles(recent('b.ts'), recent('src/a.ts'));
    await followed();
    await does();
    program.forget();
    expect(text(':scope > footer')).toContain('go to');
    await key('Escape');
    expect(program.deeds).toStrictEqual([{ kind: 'type', terminal: HERE, text: '\u001B' }]);
    await shown();
    expect(isOpen()).toBe(true);
  });

  it('a terminal tells by itself where the mouse is and who looks at it. Nobody has written that', async () => {
    await withFiles();
    await followed();
    for (const told of ['\u001B[<35;10;5M', '\u001B[M ! ', '\u001B[I', '\u001B[O']) leads.typed(told);
    await key('Escape');
    expect(isOpen()).toBe(false);
  });

  it('a small list is left before the file beside it', async () => {
    await withFiles();
    await followed();
    await follow(words('b.ts', { files: [at('b.ts')] }));
    await tell('find', { files: [[at('b.ts'), at('src/b.ts')]] });
    await key('Escape');
    expect([root().querySelector('g-which-file section'), text('g-file-view h3')]).toStrictEqual([null, 'a.ts']);
  });

  it('what is only a name is looked for everywhere, and when there are several the person says which', async () => {
    await withFiles();
    await follow(words('a.ts', { files: [at('a.ts')] }));
    expect(asked()).toStrictEqual([['a.ts'], true]);
    await tell('find', { files: [[at('a.ts'), at('src/a.ts')]] });
    expect(text('g-which-file')).toContain('Which “a.ts”?');
    await click('g-which-file button', at('src').split('\\').at(-1));
    expect([find('g-file-view h3').title, inTheTerminal()]).toStrictEqual([at('src/a.ts'), true]);
  });

  it('a long list is cut, and says so', async () => {
    await follow(words('index.ts'));
    await tell('find', { files: [Array.from({ length: 53 }, (_, number) => at(`${number}/index.ts`))] });
    expect([root().querySelectorAll('g-which-file button').length, text('g-which-file p:last-child')]).toStrictEqual([50, 'and 3 more: look for it in All files']);
  });

  it('when there is none the person hears it', async () => {
    await follow(words('src/lost.ts'));
    await tell('find', { files: [[]] });
    expect(text('g-which-file')).toContain('There is no file “src/lost.ts” here.');
  });

  it('a page of the web opens in the browser of the person, and they hear when it does not. What they do when they have had the time to read it takes that away', async () => {
    await follow(words('the change', { addresses: ['https://example.com/12'] }));
    expect(program.questions('elsewhere')).toStrictEqual([{ kind: 'elsewhere', what: 'browser', path: 'https://example.com/12', line: null }]);
    await tell('elsewhere', 'There is no browser.');
    await key('KeyA');
    expect(text('.notice')).toBe('There is no browser.');
    vi.setSystemTime(Date.now() + 3000);
    await key('KeyA');
    expect(root().querySelector('.notice')).toBeNull();
  });

  it('an answer that comes when another terminal is in front opens nothing there', async () => {
    await press('task 1');
    await follow(words('a.ts'));
    await press('task 2');
    await tell('find', { files: [[at('a.ts')]] });
    expect([inFront(), root().querySelector('g-file-view'), program.questions('find').at(-1)?.terminal]).toStrictEqual(['task 2', null, HERE]);
  });
});
