import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { begin, finish, home, openPage, opened, start, windows, withOneTerminal } from './testing/started';

beforeEach(begin);
afterEach(finish);

const SOON = { timeout: 15_000 };
const LETTERS = { name: 'windows-1251', marked: false } as const;

it('the project in which an agent names a file is found while nobody looks, and it is there the next time', async () => {
  const project = path.join(home, 'api');
  mkdirSync(path.join(project, '.git'), { recursive: true });
  writeFileSync(path.join(project, 'plan.md'), '- [x] one\n');
  const first = start();
  const { page, terminal } = await withOneTerminal();
  // The stand-in says again whatever it is told, and says that it works.
  await page.ask({ kind: 'type', terminal, text: path.join(project, 'plan.md') });
  await expect.poll(() => page.heard.filter(({ kind }) => kind === 'stirred'), SOON).toStrictEqual([{ kind: 'stirred', terminal }]);
  const { told } = await page.question({ kind: 'work', terminal, anew: true, touched: null, opened: [] });
  expect(told).toMatchObject({ folders: [{ path: home, why: 'own', keeper: 'none' }, { path: project, why: 'found', keeper: 'git' }], recent: [{ path: path.join(project, 'plan.md'), boxes: { ticked: 1, all: 1 } }] });
  windows[0]?.end(0);
  await first;
  void start();
  await expect.poll(() => windows.length, SOON).toBe(2);
  expect((await (await openPage()).question({ kind: 'work', terminal, anew: true, touched: null, opened: [] })).told).toMatchObject({ folders: [{ path: home }, { path: project, why: 'found' }], recent: [] });
});

it('a folder for temporary files that is not there keeps nobody from the window', async () => {
  vi.stubEnv('TEMP', path.join(home, 'nowhere'));
  vi.stubEnv('TMP', path.join(home, 'nowhere'));
  void start();
  await expect.poll(() => windows.length, { timeout: 15_000 }).toBe(1);
  vi.unstubAllEnvs();
});

describe('files, asked for by letters', () => {
  it('are read and written, also the largest one, whose letters take twice the room on their way', async () => {
    void start();
    const page = await openPage();
    const file = path.join(home, 'large.txt');
    writeFileSync(file, Buffer.alloc(5_242_880, 0xCF));
    const { told } = await page.question({ kind: 'file', path: file, known: null, letters: 'windows-1251' });
    if (told?.kind !== 'file' || told.file === null) throw new Error('not read');
    expect(await page.question({ kind: 'save', path: file, text: `${told.file.text.slice(1)}\u0431`, stamp: told.file.stamp, letters: LETTERS })).toMatchObject({ refused: null, told: { now: null } });
    expect(readFileSync(file).subarray(-2)).toStrictEqual(Buffer.from([0xCF, 0xE1]));
  });

  it('are listed, found by their names and changed in the tree. The folder a terminal works in stays', async () => {
    void start();
    const { page } = await withOneTerminal();
    writeFileSync(path.join(home, 'a.ts'), '');
    const { told } = await page.question({ kind: 'folders', paths: [home] });
    expect(told?.kind === 'folders' && told.folders[0]?.entries.map(({ name }) => name)).toStrictEqual(['data', 'page', 'a.ts']);
    expect((await page.question({ kind: 'names', folders: [path.join(home, 'page')] })).told).toStrictEqual({ kind: 'names', folders: [{ path: path.join(home, 'page'), files: ['index.html'] }] });
    expect((await page.question({ kind: 'make', folder: home, name: 'a.ts', what: 'file' })).refused).toBe('This name is taken.');
    expect((await page.question({ kind: 'recycle', path: home })).refused).toBe('A terminal works in this folder, so it stays as it is.');
  });

  it('are opened in another program, unless nobody may look at them', async () => {
    void start();
    const page = await openPage();
    const elsewhere = async (what: 'browser' | 'editor', where: string): Promise<string | null> => (await page.question({ kind: 'elsewhere', what, path: where, line: null })).refused;
    expect([await elsewhere('editor', '\\\\server\\share\\a.ts'), await elsewhere('editor', home), await elsewhere('browser', 'https://example.com')]).toStrictEqual(['Gripterm does not look there.', null, null]);
    expect(opened).toStrictEqual([`editor ${home}`, 'browser https://example.com']);
  });

  it('a page that is loaded again finds what was not saved', async () => {
    void start();
    const draft = { path: path.join(home, 'a.ts'), text: 'mine', stamp: null, letters: LETTERS };
    const page = await openPage();
    await page.question({ kind: 'draft', path: draft.path, draft });
    page.leave();
    expect((await (await openPage()).question({ kind: 'drafts' })).told).toStrictEqual({ kind: 'drafts', drafts: [draft] });
  });
});
