import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Question } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { begin, finish, home, openPage, opened, start, windows, withOneTerminal } from './testing/started';

beforeEach(begin);
afterEach(finish);

const SOON = { timeout: 40_000 };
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
  await expect.poll(() => windows.length, SOON).toBe(1);
  vi.unstubAllEnvs();
});

describe('a button beside a repository', () => {
  const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'a@example.com' };

  const git = (folder: string, ...args: readonly string[]): void => { execFileSync('git', args, { cwd: folder, env: ENV, stdio: 'pipe', windowsHide: true }); };

  /** A project, and a server that has one commit more. */
  function projectWith(theirs: Readonly<Record<string, string>>): string {
    const [server, project] = [path.join(home, 'server'), path.join(home, 'shop')];
    for (const folder of [server, project]) mkdirSync(folder);
    git(server, 'init', '-q', '--bare', '-b', 'main');
    git(project, 'init', '-q', '-b', 'main');
    git(project, 'commit', '-q', '--allow-empty', '-m', 'First');
    git(project, 'remote', 'add', 'origin', server);
    for (const [name, text] of Object.entries(theirs)) writeFileSync(path.join(project, name), text);
    git(project, 'add', '-A');
    git(project, 'commit', '-q', '--allow-empty', '-m', 'Second');
    git(project, 'push', '-q', 'origin', 'main');
    git(project, 'reset', '-q', '--hard', 'HEAD~1');
    return project;
  }
  const errandIn = (project: string): Omit<Question<'errand'>, 'what'> => ({ kind: 'errand', folder: project, branch: 'main', head: readFileSync(path.join(project, '.git/refs/heads/main'), 'utf8').trim(), servers: ['origin'], theirs: null });

  it('goes to its server, everybody hears how it goes, and it is written down. The next page finds it', async () => {
    const project = projectWith({});
    const run = start();
    const { page } = await withOneTerminal(project);
    const errand = errandIn(project);
    expect((await page.question({ ...errand, what: 'check' })).refused).toBeNull();
    const last = (): unknown => page.heard.findLast(({ kind }) => kind === 'errands');
    const over = { kind: 'errands', errands: [{ folder: project, what: 'check', state: 'done', words: '1 commit on origin/main is not here yet.' }] };
    await expect.poll(last, SOON).toStrictEqual(over);
    expect((await page.question({ kind: 'server', folder: project, branch: 'main', way: 'push', server: 'origin' })).refused).toBeNull();
    expect((await page.question({ kind: 'tool', folder: project })).refused).toBeNull();
    const next = await openPage();
    await expect.poll(() => next.heard.find(({ kind }) => kind === 'errands'), SOON).toStrictEqual(over);
    // Where nobody lets git in, TortoiseGit is asked for its way.
    git(project, 'remote', 'add', 'closed', 'git@example.com:shop.git');
    git(project, 'config', 'core.sshCommand', "sh -c 'echo Nobody comes in. >&2; exit 255'");
    expect((await page.question({ ...errand, what: 'check', servers: ['closed'] })).refused).toBeNull();
    await expect.poll(last, SOON).toMatchObject({ errands: [{ state: 'failed', words: expect.stringMatching(/^closed: Nobody comes in\.\nfatal: Could not read from remote repository\./u) as string }] });
    // Nothing is merged while an agent works there.
    await page.ask({ kind: 'type', terminal: { machine: page.desk()?.machine.id ?? '', number: 1 }, text: 'x' });
    await expect.poll(() => page.desk()?.terminals[0]?.state.kind, SOON).toBe('working');
    expect((await page.question({ ...errand, what: 'pull' })).refused).toBeNull();
    await expect.poll(last, SOON).toMatchObject({ errands: [{ what: 'pull', state: 'asks' }] });
    windows.at(-1)?.end(0);
    await run;
    expect([opened, readFileSync(path.join(home, 'data/log.txt'), 'utf8')]).toStrictEqual([[`git ${project}`], expect.stringContaining('check in shop, main: done')]);
  });

  it('that changes files goes on when the window is closed, and the next window does not wait for it', async () => {
    const project = projectWith({ '.gitattributes': '*.slow filter=slow -text\n', 'a.slow': 'two\n' });
    git(project, 'config', 'filter.slow.smudge', 'until [ -e ../go-on ]; do sleep 0.1; done; cat');
    let isOver = false;
    const run = start().then(() => { isOver = true; });
    const { page } = await withOneTerminal(project);
    expect((await page.question({ ...errandIn(project), what: 'pull' })).refused).toBeNull();
    await expect.poll(() => existsSync(path.join(project, '.git/index.lock')), SOON).toBe(true);
    windows.at(-1)?.end(0);
    void start();
    await expect.poll(() => windows.length, SOON).toBe(2);
    expect(isOver).toBe(false);
    writeFileSync(path.join(home, 'go-on'), '');
    await run;
    expect(readFileSync(path.join(project, 'a.slow'), 'utf8')).toBe('two\n');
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
