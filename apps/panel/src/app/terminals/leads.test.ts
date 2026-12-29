import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { appears, click, isText, tell, text, toRead, withFiles } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { find, inFront, key, lay, openPage, page, press, program, root } from '../testing/open-page';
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
  void leads.follow(pointed, SPOT);
  await settled();
}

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
  it('a file opens beside the terminal at its line, and the keyboard goes to it as soon as it is there', async () => {
    await withFiles(recent('b.ts'));
    find('g-screen-view textarea').focus();
    await follow(words('src/a.ts', { line: 3, files: [at('src/a.ts')] }));
    expect([program.questions('find'), text('g-file-view h3'), inTheTerminal()]).toStrictEqual([[], 'a.ts', false]);
    await isText(textFile(at('src/a.ts'), 'one\ntwo\nthree\n'));
    await tell('before', { text: null });
    await appears('.cm-content');
    expect(document.activeElement?.className).toContain('cm-content');
    await key('Escape');
    expect([root().querySelector('g-file-view'), inTheTerminal()]).toStrictEqual([null, true]);
  });

  it('and stays with the person who has gone back to the terminal before the file has come', async () => {
    await withFiles();
    await follow(words('src/a.ts', { files: [at('src/a.ts')] }));
    find('g-screen-view textarea').focus();
    await isText(textFile(at('src/a.ts'), 'one'));
    await tell('before', { text: null });
    await appears('.cm-content');
    expect(inTheTerminal()).toBe(true);
  });

  it('a document has the keyboard too, and so has what cannot be read', async () => {
    await toRead();
    await follow(words('docs/plan.md', { files: [at('docs/plan.md')] }));
    await isText(textFile(at('docs/plan.md'), '# Plan\n'));
    expect(document.activeElement?.tagName).toBe('G-DOCUMENT');
    await follow(words('docs/large.txt', { files: [at('docs/large.txt')] }));
    await tell('file', 'This file is too large.');
    expect(document.activeElement?.textContent).toBe('This file is too large.');
  });

  it('what is only a name is looked for everywhere, and when there are several the person says which', async () => {
    await withFiles();
    await follow(words('a.ts', { files: [at('a.ts')] }));
    expect(asked()).toStrictEqual([['a.ts'], true]);
    await tell('find', { files: [[at('a.ts'), at('src/a.ts')]] });
    expect(text('g-which-file')).toContain('Which “a.ts”?');
    await click('g-which-file button', at('src').split('\\').at(-1));
    expect(find('g-file-view h3').title).toBe(at('src/a.ts'));
    await isText(textFile(at('src/a.ts'), 'one'));
    await tell('before', { text: null });
    await appears('.cm-content');
    expect(document.activeElement?.className).toContain('cm-content');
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

  it('a page of the web opens in the browser of the person, and they hear when it does not. The next thing they do takes that away', async () => {
    await follow(words('the change', { addresses: ['https://example.com/12'] }));
    expect(program.questions('elsewhere')).toStrictEqual([{ kind: 'elsewhere', what: 'browser', path: 'https://example.com/12', line: null }]);
    await tell('elsewhere', 'There is no browser.');
    expect(text('.notice')).toBe('There is no browser.');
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
