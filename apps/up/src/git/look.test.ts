import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Git } from './git';
import { type Look, type Seen, lookAt } from './look';
import { NO_SETTINGS } from '../testing/shops';
import { PATIENT, clear } from '../testing/patience';

vi.setConfig(PATIENT);

/** Nobody's own settings, name or keys. */
const ENV = { ...process.env, ...NO_SETTINGS } as Record<string, string>;
const PERSON = { ...ENV, GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'ann@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'ann@example.com' };
const git = new Git({ find: async () => await Promise.resolve('git'), env: PERSON });
let root = '';
const at = (...ways: readonly string[]): string => path.join(root, ...ways);
const run = (folder: string, args: readonly string[], env: Readonly<Record<string, string>> = PERSON): void => { execFileSync('git', args, { cwd: at(folder), env, stdio: 'pipe', windowsHide: true }); };
const put = (way: string, text: string): string => {
  mkdirSync(path.dirname(at(way)), { recursive: true });
  writeFileSync(at(way), text);
  return at(way);
};
const commit = (folder: string, words: string, env: Readonly<Record<string, string>> = PERSON): void => { run(folder, ['add', '-A'], env); run(folder, ['commit', '-qm', words], env); };
const begin = (folder: string): void => { mkdirSync(at(folder), { recursive: true }); run(folder, ['init', '-q', '-b', 'main']); };

async function seen(folder: string, how: Partial<Look> = {}): Promise<Seen> {
  const found = await lookAt(git, at(folder), { before: null, count: true, ...how });
  if ('refused' in found) throw new Error(found.refused);
  return found;
}

beforeAll(() => { root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-look-'))); });
afterAll(async () => { await clear(root); });

describe('what has changed', () => {
  it('before the first commit everything is new, and nothing is anybody\'s work yet', async () => {
    begin('young');
    put('young/src/a.ts', 'one\n');
    expect(await seen('young')).toStrictEqual({ head: null, changed: [{ path: at('young/src/a.ts'), mark: 'new', was: null }], nested: [], mine: new Map(), counted: new Map(), history: null });
  });

  it('the commits are looked for only when somebody wants to see them, and are not counted again without a reason', async () => {
    begin('told');
    put('told/a.ts', '');
    commit('told', 'First');
    const { history } = await seen('told', { commits: true });
    expect(history).toMatchObject({ branch: 'main', servers: [], unsent: { inAll: 1, commits: [{ title: 'First' }] } });
    const before = await seen('told', { commits: true });
    expect((await seen('told', { before, commits: true })).history).toBe(before.history);
    const refused = { ...before, history: { refused: 'The disk is full.' } };
    expect((await seen('told', { before: refused, commits: true })).history).toMatchObject({ branch: 'main' });
  });

  it('every kind of change, how many lines, and what lies in there and is none of its files', async () => {
    begin('shop');
    for (const name of ['a.ts', 'b.ts', 'c.ts', 'd.ts']) put(`shop/${name}`, `${name}\n${'the same line\n'.repeat(9)}`);
    commit('shop', 'First');
    put('shop/a.ts', `a.ts\n${'the same line\n'.repeat(8)}another\nand one more\n`);
    rmSync(at('shop/b.ts'));
    run('shop', ['mv', 'c.ts', 'e.ts']);
    put('shop/d.ts', 'x');
    run('shop', ['add', 'd.ts']);
    begin('shop/inner');
    put('shop/inner/z.ts', '');
    const { changed, nested, counted } = await seen('shop');
    expect(changed.map(({ path: file, mark, was }) => [path.basename(file), mark, was])).toStrictEqual([['a.ts', 'changed', null], ['b.ts', 'gone', null], ['d.ts', 'changed', null], ['e.ts', 'moved', at('shop/c.ts')]]);
    expect(nested).toStrictEqual([at('shop/inner')]);
    expect(counted.get(at('shop/a.ts'))).toStrictEqual({ more: 2, fewer: 1, writtenAt: statSync(at('shop/a.ts')).mtimeMs });
    expect(counted.has(at('shop/b.ts'))).toBe(false);
  });

  it('lines are not counted while somebody works there: the old number is there with the text it belongs to', async () => {
    const before = await seen('shop');
    const later = new Date(Date.now() + 5000);
    utimesSync(at('shop/a.ts'), later, later);
    expect((await seen('shop', { before, count: false })).counted).toBe(before.counted);
    expect((await seen('shop', { count: false })).counted).toStrictEqual(new Map());
  });
});

describe('what the person has worked on', () => {
  it('are the files of their own commits, not those of others, of a merge, or that are gone', async () => {
    const joann = { ...ENV, GIT_AUTHOR_NAME: 'Jo Ann', GIT_AUTHOR_EMAIL: 'jo@example.com', GIT_COMMITTER_NAME: 'Jo Ann', GIT_COMMITTER_EMAIL: 'jo@example.com' };
    begin('both');
    put('both/mine.ts', '');
    put('both/gone.ts', '');
    commit('both', 'Mine', { ...PERSON, GIT_COMMITTER_DATE: '2026-01-02T03:04:05Z' });
    run('both', ['checkout', '-q', '-b', 'side']);
    put('both/side.ts', '');
    commit('both', 'Of somebody else', joann);
    run('both', ['checkout', '-q', 'main']);
    rmSync(at('both/gone.ts'));
    commit('both', 'It goes', { ...PERSON, GIT_COMMITTER_DATE: '2026-01-03T03:04:05Z' });
    run('both', ['merge', '-q', '--no-ff', '-m', 'Together', 'side']);
    // The name of a file that was deleted is still in the commit before that.
    expect([...(await seen('both')).mine]).toStrictEqual([[at('both/gone.ts'), Date.parse('2026-01-02T03:04:05Z')], [at('both/mine.ts'), Date.parse('2026-01-02T03:04:05Z')]]);
  });

  it('is looked up again only after another commit', async () => {
    const before = await seen('both', { count: false });
    expect((await seen('both', { before, count: false })).mine).toBe(before.mine);
    put('both/more.ts', '');
    commit('both', 'More');
    expect([...(await seen('both', { before, count: false })).mine.keys()]).toContain(at('both/more.ts'));
  });

  it('nobody has worked there as long as git does not know who the person is', async () => {
    const nameless = new Git({ find: async () => await Promise.resolve('git'), env: ENV });
    expect(await lookAt(nameless, at('both'), { before: null, count: true })).toMatchObject({ mine: new Map() });
  });
});

describe('looking disturbs nobody', () => {
  it('programs that are named in the settings of the repository are not started, those of the person are', async () => {
    begin('traps');
    const text = put('traps/a.txt', 'one\n');
    put('traps/.gitattributes', '*.txt filter=trap diff=trap\n*.md filter=own\n*.csv filter=odd=name\n');
    put('traps/b.md', 'one\n');
    put('traps/c.csv', 'one\n');
    commit('traps', 'First');
    const trap = (name: string): string => `node -e "require('node:fs').writeFileSync('${at(name).replaceAll('\\', '/')}','');process.stdin.pipe(process.stdout)"`;
    for (const [name, value] of [['filter.trap.clean', trap('clean')], ['filter.odd=name.clean', trap('odd')], ['filter.trap.required', 'true'], ['diff.trap.textconv', trap('textconv')], ['diff.external', trap('external')], ['core.fsmonitor', trap('fsmonitor')], ['log.showSignature', 'true']] as const) run('traps', ['config', name, value]);
    // As long as before, so that git has to compare what is in it.
    writeFileSync(text, 'two\n');
    writeFileSync(at('traps/b.md'), 'two\n');
    writeFileSync(at('traps/c.csv'), 'two\n');
    const settings = put('settings-of-the-person', `[filter "own"]\n\tclean = ${JSON.stringify(trap('own'))}\n`);
    const personal = new Git({ find: async () => await Promise.resolve('git'), env: { ...PERSON, GIT_CONFIG_GLOBAL: settings } }, PATIENT.testTimeout);
    expect(await lookAt(personal, at('traps'), { before: null, count: true })).toMatchObject({ changed: [{ path: text, mark: 'changed' }, { path: at('traps/b.md'), mark: 'changed' }, { path: at('traps/c.csv'), mark: 'changed' }] });
    expect(['clean', 'odd', 'textconv', 'external', 'fsmonitor', 'own'].filter((name) => existsSync(at(name)))).toStrictEqual(['own']);
  });

  it('nor are they when somebody looks at the commits', async () => {
    run('traps', ['config', 'gpg.program', at('nobody')]);
    expect(await seen('traps', { commits: true })).toMatchObject({ history: { unsent: { inAll: 1, commits: [{ title: 'First' }] } } });
    expect(['clean', 'odd', 'textconv', 'external', 'fsmonitor'].filter((name) => existsSync(at(name)))).toStrictEqual([]);
  });

  it('nobody looks when a program cannot be kept from starting: its name is in no letters, or git is too old to hear of it', async () => {
    const refused = { refused: expect.stringContaining('cannot be switched off') as string };
    begin('strange');
    put('strange/a.txt', 'one\n');
    commit('strange', 'First');
    const config = at('strange/.git/config');
    const before = readFileSync(config);
    writeFileSync(config, Buffer.concat([before, Buffer.from('[filter "'), Buffer.from([0xFF]), Buffer.from('"]\n\tclean = nobody\n')]));
    expect(await lookAt(git, at('strange'), { before: null, count: true })).toStrictEqual(refused);
    writeFileSync(config, Buffer.concat([before, Buffer.from('[filter "a=b"]\n\tclean = nobody\n')]));
    const old = new Git({ find: async () => await Promise.resolve('git'), env: PERSON });
    vi.spyOn(old, 'text').mockResolvedValueOnce('nobody\n');
    expect(await lookAt(old, at('strange'), { before: null, count: true })).toStrictEqual(refused);
    expect(await lookAt(git, at('strange'), { before: null, count: true })).toMatchObject({ changed: [] });
  });

  it('what git has seen is not written down', async () => {
    const index = at('traps/.git/index');
    const before = statSync(index).mtimeMs;
    const later = new Date(Date.now() + 9000);
    utimesSync(at('traps/a.txt'), later, later);
    await seen('traps');
    expect(statSync(index).mtimeMs).toBe(before);
  });

  it('a copy that is not whole is not filled up', async () => {
    begin('server');
    put('server/a.txt', 'one\n');
    commit('server', 'First');
    put('server/a.txt', 'two\n');
    commit('server', 'Second');
    run('server', ['config', 'uploadpack.allowFilter', 'true']);
    run('.', ['clone', '-q', '--filter=blob:none', `file://${at('server').replaceAll('\\', '/')}`, 'partial']);
    put('partial/a.txt', 'three\n');
    renameSync(at('server'), at('server-is-gone'));
    expect(await seen('partial')).toMatchObject({ changed: [{ mark: 'changed' }], mine: new Map([[at('partial/a.txt'), expect.any(Number) as number]]) });
  });
});

it('a folder that is no repository is refused in the words of git', async () => {
  expect(await lookAt(git, root, { before: null, count: true })).toStrictEqual({ refused: expect.stringContaining('not a git repository') as string });
});
