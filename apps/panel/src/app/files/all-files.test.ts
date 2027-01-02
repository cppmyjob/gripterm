import type { Entry, Listed, WorkFolder } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOP, at, folder, recent, textFile } from '../testing/files';
import { click, isText, shown, tell, text, withFiles, wordsIn, work } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { find, key, lay, openPage, page, press, program, root, write } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1)]);
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

/** A folder is written with a stroke at its end; what git leaves out has a minus before it, a repository a plus. */
const entry = (written: string): Entry => ({ name: written.replaceAll(/^[-+]|\/$/gu, ''), isFolder: written.endsWith('/'), isIgnored: written.startsWith('-'), isRepository: written.startsWith('+') });
const listed = (path: string, ...entries: readonly string[]): Listed => ({ path, entries: entries.map(entry), inAll: entries.length, trouble: null });
const lies = async (...folders: readonly Listed[]): Promise<void> => { await tell('folders', { folders }); };

/** The lines of the tree, each as deep as it lies. */
const lines = (): readonly string[] => [...root().querySelectorAll<HTMLElement>('g-all-files li')].map((line) => `${'.'.repeat(Number.parseInt(line.style.paddingLeft, 10) / 14)}${wordsIn(line)}`);
const asked = (): readonly string[] | undefined => program.questions('folders').at(-1)?.paths;
const row = (name: string): HTMLElement => find('g-all-files li button', name);
const pressAt = async (name: string, code: string, held: KeyboardEventInit = {}): Promise<void> => { row(name).focus(); await key(code, held); };

async function tree(over: Partial<WorkFolder> = {}, ...entries: readonly string[]): Promise<void> {
  await shown();
  await work([], { folders: [folder(over)] });
  await click('[role=tab]', 'All files');
  await lies(listed(SHOP, ...entries));
}

describe('the tree', () => {
  it('begins open, with what lies in the project of the terminal', async () => {
    await shown();
    await click('[role=tab]', 'All files');
    expect(lines()).toStrictEqual(['Looking…']);
    await work([], { folders: [folder(), folder({ path: 'C:\\api', why: 'found' })] });
    expect(asked()).toStrictEqual([SHOP]);
    await lies(listed(SHOP, 'src/', '-node_modules/', 'a.ts'));
    expect(lines()).toStrictEqual(['shop', '.src', '.node_modules', '.a.ts', 'api']);
    await click('g-all-files li button', 'shop');
    expect(lines()).toStrictEqual(['shop', 'api']);
    // Whoever closes it wants it closed.
    globalThis.dispatchEvent(new Event('focus'));
    await work();
    expect(lines()).toStrictEqual(['shop']);
  });

  it('shows what git thinks: a letter at a file, a point at a folder, and nothing at what it leaves out', async () => {
    await tree({ changed: [{ path: at('src/a.ts'), mark: 'changed' }, { path: at('src/b.ts'), mark: 'new' }, { path: at('c.ts'), mark: 'added' }] }, 'src/', '-dist/', 'c.ts');
    expect(lines()).toStrictEqual(['shop ●', '.src ●', '.dist', '.c.ts A']);
    await click('g-all-files li button', 'src');
    expect(asked()).toStrictEqual([at('src')]);
    await lies(listed(at('src'), 'a.ts', 'b.ts'));
    expect(program.questions('work').at(-1)?.touched).toBe(at('src'));
    expect(lines()).toStrictEqual(['shop ●', '.src ●', '..a.ts M', '..b.ts U', '.dist', '.c.ts A']);
    expect([...root().querySelectorAll('g-all-files li')].map((line) => line.getAttribute('data-mark'))).toStrictEqual(['changed', 'changed', 'changed', 'new', null, 'added']);
  });

  it('a press opens a file, two give it the whole width, and one that is not saved has a point', async () => {
    await tell('drafts', { drafts: [{ path: at('a.ts'), text: 'mine', stamp: null, letters: { name: 'utf-8', marked: false } }] });
    await tree({}, 'a.ts');
    expect(lines()).toStrictEqual(['shop', '.a.ts ●']);
    await click('g-all-files li button', 'a.ts');
    expect([program.questions('file').at(-1)?.path, row('a.ts').getAttribute('aria-current')]).toStrictEqual([at('a.ts'), 'true']);
    row('a.ts').dispatchEvent(new MouseEvent('dblclick'));
    await page.whenStable();
    expect(find('g-files').classList.contains('wide')).toBe(true);
  });

  it('says what it does not show', async () => {
    await tree({}, 'empty/', 'many/', 'lost/');
    for (const name of ['empty', 'many', 'lost']) await click('g-all-files li button', name);
    await lies(listed(at('empty')), { ...listed(at('many'), 'a.ts'), inAll: 1200 }, { ...listed(at('lost')), trouble: 'This folder is not there any more.' });
    expect(lines()).toStrictEqual(['shop', '.empty', '..empty', '.many', '..a.ts', '..and 1199 more: look for them by name', '.lost', '..This folder is not there any more.']);
  });

  it('a repository in it is asked about too, as long as somebody looks into it', async () => {
    await tree({}, 'vendor/', '+tool/');
    const opened = async (): Promise<unknown> => { globalThis.dispatchEvent(new Event('focus')); await work(); return program.questions('work').at(-1)?.opened; };
    expect(await opened()).toStrictEqual([]);
    await click('g-all-files li button', 'tool');
    await lies(listed(at('tool'), 't.ts'));
    await work();
    expect(await opened()).toStrictEqual([at('tool')]);
    globalThis.dispatchEvent(new Event('focus'));
    await work([], { folders: [folder(), folder({ path: at('tool'), why: 'opened', changed: [{ path: at('tool/t.ts'), mark: 'changed' }] })] });
    expect(lines()).toStrictEqual(['shop', '.vendor', '.tool ●', '..t.ts M']);
    expect(text('g-works-in')).toBe('Works in shop + Add a folder');
  });

  it('what an agent makes appears by itself, and not under the mouse', async () => {
    await tree({}, 'a.ts');
    const again = async (...entries: readonly string[]): Promise<void> => { globalThis.dispatchEvent(new Event('focus')); await work(); await lies(listed(SHOP, ...entries)); };
    await again('a.ts', 'b.ts');
    expect(lines()).toStrictEqual(['shop', '.a.ts', '.b.ts']);
    const pointer = async (kind: string): Promise<void> => { find('g-all-files').dispatchEvent(new MouseEvent(kind)); await page.whenStable(); };
    await pointer('pointermove');
    await again('a.ts', 'c.ts', 'd.ts');
    expect([lines(), text('.fresh')]).toStrictEqual([['shop', '.a.ts', '.b.ts'], '2 new']);
    await click('.fresh');
    expect(lines()).toStrictEqual(['shop', '.a.ts', '.c.ts', '.d.ts']);
    await again('a.ts');
    expect(text('.fresh')).toBe('2 gone');
    await pointer('pointerleave');
    expect([lines(), root().querySelector('.fresh')]).toStrictEqual([['shop', '.a.ts'], null]);
  });

  it('is read once more for whatever happens while it is read', async () => {
    await tree({}, 'a.ts');
    const before = program.questions('folders').length;
    for (let time = 0; time < 3; time += 1) { globalThis.dispatchEvent(new Event('focus')); await work(); }
    expect(program.questions('folders')).toHaveLength(before + 1);
    await lies(listed(SHOP, 'a.ts'));
    expect(program.questions('folders')).toHaveLength(before + 2);
  });
});

describe('from the keyboard', () => {
  it('the arrows go up and down, open and close, and Escape leads back to the terminal', async () => {
    await tree({}, 'src/', 'a.ts');
    await pressAt('src', 'ArrowRight');
    expect(asked()).toStrictEqual([at('src')]);
    await lies(listed(at('src'), 'b.ts'));
    await key('ArrowDown');
    expect(document.activeElement?.textContent).toContain('b.ts');
    await key('ArrowRight');
    await pressAt('src', 'ArrowLeft');
    expect(lines()).toStrictEqual(['shop', '.src', '.a.ts']);
    await key('Escape');
    expect(inTheTerminal()).toBe(true);
  });

  it('a file gets another name with F2, and what was written in it goes along, also when it is open', async () => {
    await tell('drafts', { drafts: [{ path: at('src/a.ts'), text: 'mine', stamp: null, letters: { name: 'utf-8', marked: false } }] });
    await tree({}, 'src/', 'b.ts');
    await click('header .unsaved');
    await pressAt('src', 'F2');
    const field = find('g-all-files form input') as HTMLInputElement;
    expect([field.value, document.activeElement === field]).toStrictEqual(['src', true]);
    field.value = 'lib';
    field.form?.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    expect(program.questions('rename')).toStrictEqual([{ kind: 'rename', path: at('src'), name: 'lib' }]);
    await tell('rename', 'This name is taken.');
    expect(text('g-all-files form [role=alert]')).toBe('This name is taken.');
    field.form?.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    program.say({ kind: 'remarks', files: ['src/a.ts', 'src-old/a.ts'].map((way) => ({ path: at(way), remarks: [{ id: 1, from: 1, to: 1, lines: ['mine'], quote: 'mine', skips: 0, words: 'Why?' }] })) });
    await tell('rename', { path: at('lib') });
    expect([asked(), root().querySelector('g-all-files form'), text('g-file-view header')]).toStrictEqual([[SHOP], null, 'a.ts ● lib New terminal ⤢ ✕']);
    expect([program.questions('draft').slice(-2).map(({ path, draft }) => [path, draft?.path]), program.questions('remark').map(({ path, remarks }) => [path, remarks.length])]).toStrictEqual([[[at('src/a.ts'), undefined], [at('lib/a.ts'), at('lib/a.ts')]], [[at('src/a.ts'), 0], [at('lib/a.ts'), 1]]]);
  });

  it('that takes Windows a while: it says so, and asks once however often Enter is pressed', async () => {
    await tree({}, 'a.ts');
    await pressAt('a.ts', 'F2');
    const field = find('g-all-files form input') as HTMLInputElement;
    field.value = 'b.ts';
    for (let times = 0; times < 2; times += 1) { field.form?.dispatchEvent(new SubmitEvent('submit', { cancelable: true })); await page.whenStable(); }
    expect([program.questions('rename').length, text('g-all-files form [role=status]')]).toStrictEqual([1, 'Renaming…']);
    await tell('rename', 'This name is taken.');
    expect(root().querySelector('g-all-files form [role=status]')).toBeNull();
  });

  it('Escape or going away leaves the name as it was, and so does the same name', async () => {
    await tree({}, 'a.ts');
    for (const leave of [async () => await key('Escape'), async () => { find('g-all-files form input').blur(); await page.whenStable(); }, async () => { find('g-all-files form').dispatchEvent(new SubmitEvent('submit', { cancelable: true })); await page.whenStable(); }]) {
      await pressAt('a.ts', 'F2');
      await leave();
      expect(lines()).toStrictEqual(['shop', '.a.ts']);
    }
    expect(program.questions('rename')).toStrictEqual([]);
  });

  it('Delete asks first, moves it to the Recycle Bin, and says what stays', async () => {
    await tree({}, 'a.ts');
    await pressAt('a.ts', 'Delete');
    expect(text('[role=alertdialog]')).toBe('Move “a.ts” to the Recycle Bin? Move it Keep it');
    await click('[role=alertdialog] button', 'Keep it');
    await pressAt('a.ts', 'Delete');
    await key('Escape');
    expect([root().querySelector('[role=alertdialog]'), program.questions('recycle')]).toStrictEqual([null, []]);
    await pressAt('a.ts', 'Delete');
    await click('[role=alertdialog] button', 'Move it');
    expect(program.questions('recycle')).toStrictEqual([{ kind: 'recycle', path: at('a.ts') }]);
    await tell('recycle', 'It is too large for the Recycle Bin. It stays where it is.');
    await lies(listed(SHOP, 'a.ts'));
    expect(text('g-all-files p[role=alert]')).toBe('It is too large for the Recycle Bin. It stays where it is.');
  });

  it('a folder the agent works in stays as it is', async () => {
    await tree({}, 'a.ts');
    await pressAt('shop', 'F2');
    await pressAt('shop', 'Delete');
    expect([root().querySelector('g-all-files form'), root().querySelector('[role=alertdialog]')]).toStrictEqual([null, null]);
  });
});

const rightClick = async (selector: string, name = '', where: MouseEventInit = { clientX: 30, clientY: 40 }): Promise<void> => { find(selector, name).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...where })); await page.whenStable(); };

describe('the menu', () => {
  const items = (): readonly string[] => [...root().querySelectorAll('g-file-menu button')].map(wordsIn);

  it('has everything for a file, less for a folder, and still less for what stays', async () => {
    await tree({}, 'src/', 'a.ts');
    await rightClick('g-all-files li button', 'a.ts');
    expect(items()).toStrictEqual(['New file', 'New folder', 'Rename F2', 'Move to the Recycle Bin Delete', 'Put the path into the terminal Alt+I', 'New terminal with this file', 'Copy the path', 'Open in the editor', 'Show in its folder']);
    expect(find('g-file-menu [role=menu]').style.left).toBe('30px');
    await rightClick('g-all-files li button', 'src');
    expect(items()).not.toContain('Open in the editor');
    await rightClick('g-all-files li button', 'shop');
    expect(items()).toStrictEqual(['New file', 'New folder', 'Put the path into the terminal Alt+I', 'Copy the path', 'Show in its folder']);
  });

  it('is gone through with the arrows, and closes with Escape or a press beside it', async () => {
    await tree({}, 'a.ts');
    row('a.ts').focus();
    await rightClick('g-all-files li button', 'a.ts', {});
    const focused = (): string | undefined => document.activeElement?.textContent.trim();
    expect(focused()).toBe('New file');
    await key('ArrowUp');
    expect(focused()).toBe('Show in its folder');
    await key('ArrowDown');
    await key('ArrowDown');
    expect(focused()).toBe('New folder');
    await key('KeyA');
    await key('Escape');
    expect([root().querySelector('g-file-menu'), document.activeElement === row('a.ts')]).toStrictEqual([null, true]);
    await key('F10');
    expect(root().querySelector('g-file-menu')).toBeNull();
    await key('F10', { shiftKey: true });
    expect(items()).toHaveLength(9);
    await key('Escape');
    await rightClick('g-all-files li button', 'a.ts');
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    await page.whenStable();
    expect(root().querySelector('g-file-menu')).toBeNull();
  });

  it('makes a file beside the one it is about, and opens it', async () => {
    await tree({}, 'src/', 'a.ts');
    await rightClick('g-all-files li button', 'a.ts');
    await click('g-file-menu button', 'New file');
    await write('name', 'docs/new.md');
    find('g-all-files form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    expect(program.questions('make')).toStrictEqual([{ kind: 'make', folder: SHOP, name: 'docs/new.md', what: 'file' }]);
    await tell('make', { path: at('docs/new.md') });
    await isText(textFile(at('docs/new.md'), ''));
    expect(text('g-file-view h3')).toBe('new.md');
  });

  it('makes a folder in a closed one, which opens for that', async () => {
    await tree({}, 'src/');
    await rightClick('g-all-files li button', 'src');
    await click('g-file-menu button', 'New folder');
    expect(asked()).toStrictEqual([at('src')]);
    await write('name', 'deep');
    find('g-all-files form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    await tell('make', { path: at('src/deep') });
    expect([program.questions('make').at(-1)?.what, root().querySelector('g-file-view'), asked()]).toStrictEqual(['folder', null, [at('src')]]);
  });

  it('renames, asks before the Recycle Bin, copies the path, and opens other programs', async () => {
    const copied = vi.fn(async () => { await Promise.resolve(); });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } });
    await tree({}, 'a.ts');
    const choose = async (words: string): Promise<void> => { await rightClick('g-all-files li button', 'a.ts'); await click('g-file-menu button', words); };
    await choose('Copy the path');
    expect(copied).toHaveBeenCalledWith(at('a.ts'));
    await choose('Show in its folder');
    await choose('Open in the editor');
    expect(program.questions('elsewhere').map(({ what, path }) => [what, path])).toStrictEqual([['folder', at('a.ts')], ['editor', at('a.ts')]]);
    await tell('elsewhere', 'There is no such program.');
    expect(text('g-all-files p[role=alert]')).toBe('There is no such program.');
    await choose('Move to the Recycle Bin');
    expect(root().querySelector('[role=alertdialog]')).not.toBeNull();
    await key('Escape');
    await choose('Rename');
    expect(root().querySelector('g-all-files form')).not.toBeNull();
  });

  it('is there for the recent files too, without what changes the tree', async () => {
    await withFiles(recent('a.ts'));
    await rightClick('g-file-row button', 'a.ts');
    expect(items()).toStrictEqual(['Put the path into the terminal Alt+I', 'New terminal with this file', 'Copy the path', 'Open in the editor', 'Show in its folder']);
  });
});

describe('looking for a file by its name', () => {
  it('all names come at once, and every letter is answered at once', async () => {
    await tree({ changed: [{ path: at('src/cart.ts'), mark: 'changed' }] }, 'src/');
    find('g-all-files input[type=search]').focus();
    expect(program.questions('names')).toStrictEqual([{ kind: 'names', folders: [SHOP] }]);
    await write('find', 'cart');
    expect(text('g-all-files p')).toBe('Looking…');
    await tell('names', { folders: [{ path: SHOP, files: ['src/cart.ts', ...Array.from({ length: 101 }, (_, file) => `src/cart/${file}.md`)] }] });
    const rows = [...root().querySelectorAll('g-file-row')].map(wordsIn);
    expect([rows.length, rows[0], text('g-all-files > p')]).toStrictEqual([100, 'cart.ts src M', 'and 2 more: write more of the name']);
    await click('g-file-row button', 'cart.ts');
    find('g-file-row button', 'cart.ts').dispatchEvent(new MouseEvent('dblclick'));
    await page.whenStable();
    expect([text('g-file-view h3'), find('g-files').classList.contains('wide')]).toStrictEqual(['cart.ts', true]);
    await key('KeyK', { altKey: true });
    await rightClick('g-file-view header');
    expect(root().querySelectorAll('g-file-menu button')).toHaveLength(5);
    await key('Escape');
    await rightClick('g-file-row button', '0.md');
    expect(root().querySelectorAll('g-file-menu button')).toHaveLength(5);
    await key('Escape');
    // Another terminal has other files, and what is looked for is looked for there.
    await lay([terminal(1), terminal(2)]);
    await press('task 2');
    // One answer is still for the terminal before.
    for (const path of [SHOP, 'C:\\api']) await work([], { folders: [folder({ path })] });
    expect([program.questions('names').at(-1)?.folders, text('g-all-files p')]).toStrictEqual([['C:\\api'], 'Looking…']);
    await tell('names', { folders: [{ path: 'C:\\api', files: ['cart.py'] }] });
    expect([...root().querySelectorAll('g-file-row')].map(wordsIn)).toStrictEqual(['cart.py']);
    await write('find', 'nobody');
    expect(text('g-all-files p')).toBe('No file has that in its name. Those git leaves out are not looked through.');
    // The first Escape takes the words away, and the next one leads back to the terminal.
    find('g-all-files input[type=search]').focus();
    await key('Escape');
    expect([lines(), inTheTerminal()]).toStrictEqual([['api'], false]);
    await key('Escape');
    expect(inTheTerminal()).toBe(true);
  });
});
