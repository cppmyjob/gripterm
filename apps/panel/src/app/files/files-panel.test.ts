import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, folder, recent, textFile } from '../testing/files';
import { click, opened, shown, tell, text, withFiles, wordsIn, work } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { terminal } from '../testing/pretend-connection';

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

const files = (): HTMLElement | null => root().querySelector('g-files');
const rows = (): readonly string[] => [...root().querySelectorAll('g-file-row')].map(wordsIn);

describe('the panel', () => {
  it('opens and closes with a key or a press, and the keyboard stays at the terminal', async () => {
    expect(files()).toBeNull();
    await key('KeyF', ALT);
    expect(program.sent.at(-1)).toStrictEqual({ kind: 'arrange', files: { open: true, width: 620 } });
    await shown();
    expect([files() !== null, inTheTerminal(), root().style.getPropertyValue('--files')]).toStrictEqual([true, true, '620px']);
    await click('header button', 'Files');
    expect(program.sent.at(-1)).toStrictEqual({ kind: 'arrange', files: { open: false, width: 620 } });
    await click('g-files nav button', 'Close');
    expect(program.sent.at(-1)).toStrictEqual({ kind: 'arrange', files: { open: false, width: 620 } });
    await shown(false);
    expect([files(), root().style.getPropertyValue('--files')]).toStrictEqual([null, '0px']);
  });

  it('is as wide as somebody pulls it, within its limits, and says so when they let go', async () => {
    await withFiles();
    const pull = async (kind: string, clientX: number): Promise<void> => { document.dispatchEvent(new MouseEvent(kind, { clientX })); await page.whenStable(); };
    find('.grip').dispatchEvent(new MouseEvent('pointerdown', { clientX: 1000, bubbles: true, cancelable: true }));
    const before = program.sent.length;
    await pull('pointermove', 900);
    expect([root().style.getPropertyValue('--files'), program.sent.length]).toStrictEqual(['720px', before]);
    await pull('pointermove', 5000);
    await pull('pointerup', 5000);
    expect(program.sent.at(-1)).toStrictEqual({ kind: 'arrange', files: { open: true, width: 320 } });
    await pull('pointermove', 0);
    expect(root().style.getPropertyValue('--files')).toBe('320px');
    // It has not heard of the first one yet, and the next one counts on from there.
    await shown(true, 400);
    find('.grip').focus();
    await key('ArrowLeft');
    await key('ArrowRight');
    expect(program.sent.slice(-2)).toStrictEqual([440, 400].map((width) => ({ kind: 'arrange', files: { open: true, width } })));
  });

  it('is as wide as usual again with two clicks on its edge', async () => {
    await withFiles();
    await shown(true, 900);
    find('.grip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await page.whenStable();
    expect([program.sent.at(-1), root().style.getPropertyValue('--files')]).toStrictEqual([{ kind: 'arrange', files: { open: true, width: 620 } }, '620px']);
  });

  it('F6 goes round: the terminal, the list, the file', async () => {
    await withFiles(recent('a.ts'));
    await key('F6');
    expect([document.activeElement?.closest('g-file-row') !== null, inTheTerminal()]).toStrictEqual([true, false]);
    await key('F6');
    expect(inTheTerminal()).toBe(true);
    await opened('a.ts', textFile(at('a.ts'), 'one'));
    await key('F6');
    await key('F6');
    expect(document.activeElement).toBe(find('.cm-content'));
    await key('F6');
    expect(inTheTerminal()).toBe(true);
  });
});

describe('where the agent works', () => {
  it('stands above the files, and what git has to complain of', async () => {
    await shown();
    await work([], { folders: [folder(), folder({ path: 'C:\\work\\api', why: 'found', trouble: 'fatal: index file corrupt' }), folder({ path: 'C:\\old', why: 'added', keeper: 'svn' })] });
    expect(text('g-works-in')).toBe('Works in shop api ✕ old ✕ + Add a folder api: fatal: index file corrupt');
    expect(find('.chip', 'api').title).toBe('C:\\work\\api\nThe agent has named a file in it');
  });

  it('says which folder has come by itself and why, until the person says that they know. That leaves the keyboard where it is', async () => {
    await shown();
    const api = folder({ path: 'C:\\work\\api', why: 'found', news: 'free-delivery.ts' });
    const known = async (touched: string): Promise<void> => {
      expect(find('g-works-in .news button').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false);
      await click('g-works-in .news button');
      expect([program.deeds.at(-1), inTheTerminal()]).toStrictEqual([{ kind: 'seen-folders', terminal: HERE }, true]);
      program.answer();
      await vi.waitFor(() => { expect(program.questions('work').at(-1)?.touched).toBe(touched); }, PATIENTLY);
    };
    await work([], { folders: [folder(), api] });
    expect(text('g-works-in .news')).toBe('api came by itself: the agent has named free-delivery.ts there. OK');
    await known('C:\\work\\api');
    await work([], { folders: [folder(), folder({ path: 'C:\\web', why: 'found', news: '' }), api, folder({ path: 'C:\\docs', why: 'found', news: 'a.md' })] });
    expect(text('g-works-in .news')).toBe('web came by itself: the agent has named a file there. So did 2 more. OK');
    await known('C:\\web');
    await work([], { folders: [folder(), folder({ path: 'C:\\web', why: 'found' })] });
    expect(root().querySelector('g-works-in .news')).toBeNull();
  });

  it('a folder is taken away, or chosen in the window of the system', async () => {
    await shown();
    await work([], { folders: [folder(), folder({ path: 'C:\\work\\api', why: 'found' })] });
    await click('[aria-label="Take api away"]');
    expect(program.deeds.at(-1)).toStrictEqual({ kind: 'drop-folder', terminal: HERE, folder: 'C:\\work\\api' });
    await press('Add a folder');
    const asked = program.sent.at(-1);
    // Somebody else has come to the front while the window for folders was open.
    await press('task 2');
    program.say({ kind: 'browsed', id: asked?.kind === 'browse' ? asked.id : '', folder: 'D:\\web', refused: null });
    await vi.waitFor(() => { expect(program.deeds.at(-1)).toStrictEqual({ kind: 'add-folder', terminal: HERE, folder: 'D:\\web' }); }, PATIENTLY);
    program.answer('You have added 20 folders here. Take one away first.');
    await vi.waitFor(() => { expect(text('g-works-in [role=alert]')).toContain('Take one away first'); }, PATIENTLY);
  });
});

describe('the recent files', () => {
  it('say what they are, where, how much and when, and what git thinks of them', async () => {
    await shown();
    expect(text('g-recent-files')).toBe('Looking…');
    await work([]);
    expect(text('g-recent-files')).toBe('Nothing is changed here now. A file that is written appears by itself.');
    globalThis.dispatchEvent(new Event('focus'));
    await work([
      recent('docs/plan.md', { boxes: { ticked: 3, all: 5 }, mark: 'changed', lines: { more: 12, fewer: 3 } }),
      recent('a.ts', { mark: 'new', lines: { more: 4, fewer: 0 }, agoMs: 7_200_000 }),
      { ...recent('x'), path: 'C:\\Users\\me\\plans\\idea.md' },
    ]);
    expect(rows()).toStrictEqual(['plan.md docs 3 of 5 +12 −3 2 min M', 'a.ts +4 2 h U', 'idea.md C:\\Users\\me\\plans 2 min']);
  });

  it('those of the last commits are folded away below them: a press shows them, and they are there when the person comes back to the list', async () => {
    const names = (): readonly string[] => rows().map((row) => row.slice(0, 4));
    await withFiles(recent('a.ts', { mark: 'changed' }), recent('b.ts', { committed: true }), recent('c.ts', { committed: true, agoMs: 86_400_000 }));
    expect([names(), text('g-recent-files .past')]).toStrictEqual([['a.ts'], 'From your last commits 2']);
    await click('g-recent-files .past');
    expect(names()).toStrictEqual(['a.ts', 'b.ts', 'c.ts']);
    await press('All files');
    await press('Recent');
    expect(names()).toStrictEqual(['a.ts', 'b.ts', 'c.ts']);
    await click('g-recent-files .past');
    expect(names()).toStrictEqual(['a.ts']);
  });

  it('are not said to be none where nobody can tell: in a folder that Subversion keeps, or nobody', async () => {
    await shown();
    const says = async (...folders: readonly ReturnType<typeof folder>[]): Promise<string> => { globalThis.dispatchEvent(new Event('focus')); await work([], { folders }); return text('g-recent-files'); };
    const HONEST = 'What has changed is seen only where git keeps the files. A file that an agent writes appears by itself.';
    expect([await says(folder({ keeper: 'svn' })), await says(folder(), folder({ path: 'C:\\notes', keeper: 'none' })), await says(folder())]).toStrictEqual([HONEST, HONEST, 'Nothing is changed here now. A file that is written appears by itself.']);
  });

  it('there may be none but those of the last commits, and these too stay where they are while the mouse is over them', async () => {
    await withFiles(recent('b.ts', { committed: true }));
    expect(text('g-recent-files')).toBe('Nothing is changed here now. A file that is written appears by itself. From your last commits 1');
    find('g-recent-files').dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
    globalThis.dispatchEvent(new Event('focus'));
    await work([recent('a.ts', { agoMs: 0 }), recent('b.ts', { committed: true })]);
    expect([rows(), text('.fresh')]).toStrictEqual([[], '1 new']);
  });

  it('why there are none', async () => {
    await shown();
    await tell('work', 'This terminal is not here any more.');
    expect(text('g-recent-files')).toBe('This terminal is not here any more.');
  });

  it('do not move while the mouse is over them: how many there are to see stands above, and a press shows them', async () => {
    await withFiles(recent('a.ts'), recent('b.ts'));
    const pointer = async (kind: string): Promise<void> => { find('g-recent-files').dispatchEvent(new MouseEvent(kind, { bubbles: true })); await page.whenStable(); };
    await pointer('pointermove');
    const now = [recent('b.ts', { agoMs: 0 }), recent('c.ts', { agoMs: 0 }), recent('a.ts')];
    globalThis.dispatchEvent(new Event('focus'));
    await work(now);
    expect([rows().map((row) => row.slice(0, 4)), text('.fresh')]).toStrictEqual([['a.ts', 'b.ts'], '2 new']);
    await click('.fresh');
    expect([rows().map((row) => row.slice(0, 4)), root().querySelector('.fresh')]).toStrictEqual([['b.ts', 'c.ts', 'a.ts'], null]);
    await pointer('pointermove');
    globalThis.dispatchEvent(new Event('focus'));
    await work([recent('d.ts', { agoMs: 0 }), ...now]);
    expect(rows()).toHaveLength(3);
    await pointer('pointerleave');
    expect(rows()).toHaveLength(4);
    // Another terminal has other files, wherever the mouse is.
    await pointer('pointermove');
    await key('Digit2', ALT);
    await work([recent('z.ts')]);
    expect(rows().map((row) => row.slice(0, 4))).toStrictEqual(['z.ts']);
  });

  it('the arrows go from one to the next, and Escape leads back to the terminal', async () => {
    await withFiles(recent('a.ts'), recent('b.ts'));
    await key('F6');
    await key('ArrowDown');
    expect(document.activeElement?.textContent).toContain('b.ts');
    await key('ArrowDown');
    await key('ArrowUp');
    expect(document.activeElement?.textContent).toContain('a.ts');
    await key('Escape');
    expect(inTheTerminal()).toBe(true);
  });
});
