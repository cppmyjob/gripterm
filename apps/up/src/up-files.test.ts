import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Seen } from '@gripterm/core';
import type { Question } from '@gripterm/protocol';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, changed, closeShops, copy, openShops, others, set, standsAt } from './testing/shops';
import { STAND_IN, begin, finish, home, openPage, opened, start, windows, withOneTerminal } from './testing/started';
import { PATIENT } from './testing/patience';

vi.setConfig(PATIENT);

beforeEach(begin);
afterEach(finish);

const SOON = { timeout: 60_000 };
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
  // Git takes a moment to say that this is no repository at all, and then the file that was named is all there is.
  await expect.poll(async () => (await page.question({ kind: 'work', terminal, anew: true, touched: null, opened: [] })).told, SOON).toMatchObject({ folders: [{ path: home, why: 'own', keeper: 'none' }, { path: project, why: 'found', keeper: 'git' }], recent: [{ path: path.join(project, 'plan.md'), boxes: { ticked: 1, all: 1 } }] });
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
  await expect.poll(() => windows.length, SOON).toBe(1);
  vi.unstubAllEnvs();
});

describe('a button beside a repository', () => {
  beforeAll(openShops);
  afterAll(closeShops);
  const errandIn = (name: string): Omit<Question<'errand'>, 'what'> => ({ kind: 'errand', folder: at(name), branch: 'main', head: standsAt(name).head, servers: ['origin'], theirs: null });
  /** What the page has heard of it the last time. */
  const heardBy = ({ heard }: Awaited<ReturnType<typeof openPage>>) => (): unknown => heard.findLast(({ kind }) => kind === 'errands');

  it('goes to its server, everybody hears how it goes, and it is written down. The next page finds it', async () => {
    copy('shop');
    others('shop', 'main', 'theirs');
    const run = start();
    const { page } = await withOneTerminal(at('shop'));
    expect((await page.question({ ...errandIn('shop'), what: 'check' })).refused).toBeNull();
    const over = { kind: 'errands', errands: [{ folder: at('shop'), what: 'check', state: 'done', words: '1 commit on origin/main is not here yet.' }] };
    await expect.poll(heardBy(page), SOON).toStrictEqual(over);
    expect((await page.question({ kind: 'server', folder: at('shop'), branch: 'main', way: 'push', server: 'origin' })).refused).toBeNull();
    expect((await page.question({ kind: 'tool', folder: at('shop') })).refused).toBeNull();
    await expect.poll(heardBy(await openPage()), SOON).toStrictEqual(over);
    windows.at(-1)?.end(0);
    await run;
    expect([opened, readFileSync(path.join(home, 'data/log.txt'), 'utf8')]).toStrictEqual([[`git ${at('shop')}`], expect.stringContaining('check in shop, main: done')]);
  });

  it('asks TortoiseGit for its way where nobody lets git in, and nothing is merged while an agent works there', async () => {
    copy('closed');
    others('closed', 'main', 'theirs');
    set('closed', 'remote "locked"', 'url = git@example.com:shop.git');
    set('closed', 'core', 'sshCommand = "sh -c \'echo Nobody comes in. >&2; exit 255\'"');
    void start();
    const { page, terminal } = await withOneTerminal(at('closed'));
    expect((await page.question({ ...errandIn('closed'), what: 'check', servers: ['locked'] })).refused).toBeNull();
    await expect.poll(heardBy(page), SOON).toMatchObject({ errands: [{ state: 'failed', words: expect.stringMatching(/^locked: Nobody comes in\.\nfatal: Could not read from remote repository\./u) as string }] });
    await page.ask({ kind: 'type', terminal, text: 'x' });
    await expect.poll(() => page.desk()?.terminals[0]?.state.kind, SOON).toBe('working');
    expect((await page.question({ ...errandIn('closed'), what: 'pull' })).refused).toBeNull();
    await expect.poll(heardBy(page), SOON).toMatchObject({ errands: [{ what: 'pull', state: 'asks' }] });
  });

  it('that changes files goes on when the window is closed, and the next window does not wait for it', async () => {
    changed('slow', { '.gitattributes': '*.slow filter=slow -text\n', 'a.slow': 'two\n' });
    set('slow', 'filter "slow"', 'smudge = "until [ -e .git/go-on ]; do sleep 0.1; done; cat"');
    let isOver = false;
    const run = start().then(() => { isOver = true; });
    const { page } = await withOneTerminal(at('slow'));
    expect((await page.question({ ...errandIn('slow'), what: 'pull' })).refused).toBeNull();
    await expect.poll(() => existsSync(at('slow/.git/index.lock')), SOON).toBe(true);
    windows.at(-1)?.end(0);
    void start();
    await expect.poll(() => windows.length, SOON).toBe(2);
    expect(isOver).toBe(false);
    writeFileSync(at('slow/.git/go-on'), '');
    await run;
    expect(readFileSync(at('slow/a.slow'), 'utf8')).toBe('two\n');
  });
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
    expect(told?.kind === 'folders' && told.folders[0]?.entries.map(({ name }) => name)).toStrictEqual(['data', 'mods', 'page', 'a.ts']);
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

  it('a window says what nobody could read before there was one: the program may have been started without a console', async () => {
    mkdirSync(path.join(home, 'data', 'remarks'), { recursive: true });
    writeFileSync(path.join(home, 'data', 'remarks', `${'a'.repeat(32)}.json`), '{ half');
    void start();
    const troubles = ({ heard }: Awaited<ReturnType<typeof openPage>>): unknown => heard.filter(({ kind }) => kind === 'trouble');
    const pages = [await openPage(), await openPage()] as const;
    await expect.poll(() => pages[1].desk(), SOON).toBeDefined();
    expect(pages.map(troubles)).toStrictEqual([[{ kind: 'trouble', words: expect.stringMatching(/^The notes about a file could not be read\. It was put aside: /u) as unknown }], []]);
  });

  it('what the person has noted in them is there for every page, and goes when its agent has the message', async () => {
    // It shows only that something long stands in its line.
    const line = ({ rows }: Seen): string => (rows.join('').split('got').length === 2 ? 'all of it' : '');
    void start({ agents: [{ ...STAND_IN, line, holds: () => true }] });
    const { page, terminal } = await withOneTerminal();
    const plan = path.join(home, 'plan.md');
    const noted = { path: plan, remarks: [{ id: 1, from: 1, to: 1, lines: ['# Plan'], quote: 'Plan', skips: 0, words: 'Which one?' }] };
    expect((await page.question({ kind: 'remark', ...noted })).refused).toBeNull();
    const now = ({ heard }: typeof page): unknown => heard.findLast((letter) => letter.kind === 'remarks')?.files;
    const other = await openPage();
    await expect.poll(() => [now(page), now(other)], SOON).toStrictEqual([[noted], [noted]]);
    await expect.poll(() => page.desk()?.terminals[0]?.state.kind, SOON).toBe('idle');
    expect((await page.ask({ kind: 'put', terminal, text: 'Notes on plan.md, 1 place.\n\nWhich one?', send: true, waits: 'remarks', remarks: { path: plan, ids: [1], words: '' } })).refused).toBeNull();
    await expect.poll(() => [now(page), now(other)], SOON).toStrictEqual([[], []]);
  });
});
