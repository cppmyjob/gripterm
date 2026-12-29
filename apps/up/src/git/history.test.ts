import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { History } from '@gripterm/protocol';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Git } from './git';
import { type KnownHistory, historyOf, tellHistory } from './history';

/** Nobody's own settings, name or keys. */
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'a@example.com' } as Record<string, string>;
const git = new Git({ find: async () => await Promise.resolve('git'), env: ENV });
let root = '';
/** Every commit is a minute younger than the one before. */
let clock = Date.parse('2026-01-02T03:04:00Z');
const at = (way: string): string => path.join(root, way);
const run = (folder: string, ...args: readonly string[]): string => execFileSync('git', args, { cwd: at(folder), env: { ...ENV, GIT_AUTHOR_DATE: `${clock / 1000} +0000`, GIT_COMMITTER_DATE: `${clock / 1000} +0000` }, stdio: 'pipe', windowsHide: true }).toString().trim();
function commit(folder: string, ...titles: readonly string[]): void {
  for (const title of titles) {
    clock += 60_000;
    run(folder, 'commit', '-q', '--allow-empty', '-m', title);
  }
}
function begin(folder: string, ...how: readonly string[]): void {
  mkdirSync(at(folder));
  run(folder, 'init', '-q', '-b', 'main', '--template=', ...how);
}
/** A server that lies beside, with one branch of two commits, and a copy of it. */
function copy(name: string): void {
  for (const part of ['-server', '']) cpSync(at(`first${part}`), at(`${name}${part}`), { recursive: true });
  const config = at(`${name}/.git/config`);
  writeFileSync(config, readFileSync(config, 'utf8').replace('first-server', `${name}-server`));
}
/** Somebody else sends something to that server. */
function others(name: string, branch: string, ...titles: readonly string[]): void {
  run('.', 'clone', '-q', '-b', branch, `${name}-server`, `${name}-others`);
  commit(`${name}-others`, ...titles);
  run(`${name}-others`, 'push', '-q', 'origin', branch);
  rmSync(at(`${name}-others`), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-history-')));
  begin('first-server', '--bare');
  begin('first');
  run('first', 'remote', 'add', 'origin', at('first-server'));
  commit('first', 'one', 'two');
  run('first', 'push', '-q', '-u', 'origin', 'main');
});
afterAll(() => { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

async function known(folder: string, before: KnownHistory | null = null): Promise<KnownHistory> {
  const [branch = '', head = ''] = [['symbolic-ref', '-q', '--short', 'HEAD'], ['rev-parse', '-q', '--verify', 'HEAD']].map((args) => { try { return run(folder, ...args); } catch { return ''; } });
  const found = await historyOf(git, at(folder), { here: { branch: branch === '' ? null : branch, head: head === '' ? null : head }, before });
  if ('refused' in found) throw new Error(found.refused);
  return found;
}
const told = async (folder: string): Promise<History> => await tellHistory(await known(folder), clock);
/** As a person would write it down: what goes where, and the titles. */
async function seen(folder: string): Promise<object> {
  const { branch, push, pull, unsent, elsewhere, coming, sent } = await told(folder);
  const titles = (commits: History['sent']): string => commits.map(({ title }) => title).join(', ');
  const side = (one: History['push']): string => (one === null ? 'nowhere' : `${one.server}/${branch}${one.isThere === null ? ', not known' : one.isThere ? '' : ', new'}`);
  return { push: side(push), pull: side(pull), unsent: `${unsent.inAll}: ${titles(unsent.commits)}`, elsewhere, coming: `${coming.inAll}: ${titles(coming.commits)}`, sent: titles(sent) };
}

describe('which commits are not sent, which come, and which are on the server', () => {
  it('a branch that is linked with one of the same name', async () => {
    copy('linked');
    expect(await seen('linked')).toStrictEqual({ push: 'origin/main', pull: 'origin/main', unsent: '0: ', elsewhere: 0, coming: '0: ', sent: 'two, one' });
    commit('linked', 'three', 'four');
    others('linked', 'main', 'theirs');
    // Nobody has asked the server yet.
    expect(await seen('linked')).toMatchObject({ unsent: '2: four, three', coming: '0: ', sent: 'two, one' });
    run('linked', 'fetch', '-q');
    expect(await seen('linked')).toStrictEqual({ push: 'origin/main', pull: 'origin/main', unsent: '2: four, three', elsewhere: 0, coming: '1: theirs', sent: 'two, one' });
  });

  it('a file with the name of a branch is no branch', async () => {
    copy('named');
    mkdirSync(at('named/refs/remotes/origin'), { recursive: true });
    writeFileSync(at('named/refs/remotes/origin/main'), '');
    commit('named', 'three');
    expect(await seen('named')).toMatchObject({ unsent: '1: three', sent: 'two, one' });
  });

  it('nothing is counted as less than nothing when somebody sends something between two questions', async () => {
    copy('quick');
    commit('quick', 'three');
    const text = git.text.bind(git);
    const asks = vi.spyOn(git, 'text').mockImplementation(async (folder, args, given) => (args[1] === '--boundary' ? await Promise.resolve('') : await text(folder, args, given)));
    expect(await seen('quick')).toMatchObject({ unsent: '1: three', elsewhere: 0 });
    asks.mockRestore();
  });

  it('one that was begun from a branch of the server is new there, and its link does not count', async () => {
    copy('fresh');
    run('fresh', 'checkout', '-q', '-b', 'fix/limit', 'origin/main');
    expect(run('fresh', 'config', 'branch.fix/limit.merge')).toBe('refs/heads/main');
    commit('fresh', 'fixed');
    expect(await seen('fresh')).toStrictEqual({ push: 'origin/fix/limit, new', pull: 'origin/fix/limit, new', unsent: '1: fixed', elsewhere: 0, coming: '0: ', sent: 'two, one' });
  });

  it('after a merge everything it has brought, and what another branch of the server has already is counted', async () => {
    copy('merged');
    run('merged', 'checkout', '-q', '-b', 'side', 'HEAD~1');
    commit('merged', 'side one', 'side two');
    run('merged', 'push', '-q', 'origin', 'side');
    commit('merged', 'side three');
    run('merged', 'checkout', '-q', 'main');
    commit('merged', 'three');
    clock += 60_000;
    run('merged', 'merge', '-q', '--no-ff', '-m', 'together', 'side');
    expect(await seen('merged')).toMatchObject({ unsent: '3: together, three, side three', elsewhere: 2, sent: 'two, one' });
  });

  it('without a server there are only commits, and nowhere to send them', async () => {
    begin('alone');
    expect(await seen('alone')).toStrictEqual({ push: 'nowhere', pull: 'nowhere', unsent: '0: ', elsewhere: 0, coming: '0: ', sent: '' });
    commit('alone', 'one', 'two');
    expect(await seen('alone')).toMatchObject({ push: 'nowhere', unsent: '2: two, one', sent: '' });
  });

  it('with two of them it is fetched from one and sent to the other. What the first one has is counted', async () => {
    copy('two');
    begin('two-mine', '--bare');
    run('two', 'remote', 'add', 'mine', at('two-mine'));
    run('two', 'config', 'remote.pushDefault', 'mine');
    commit('two', 'three');
    expect(await seen('two')).toStrictEqual({ push: 'mine/main, new', pull: 'origin/main', unsent: '1: three', elsewhere: 2, coming: '0: ', sent: '' });
    run('two', 'push', '-q', 'mine', 'main~1:refs/heads/main');
    expect(await seen('two')).toStrictEqual({ push: 'mine/main', pull: 'origin/main', unsent: '1: three', elsewhere: 0, coming: '0: ', sent: 'two, one' });
  });

  it('before the first commit there may be some on the server', async () => {
    copy('young');
    run('young', 'checkout', '-q', '--orphan', 'next');
    run('young', 'branch', '-q', '-D', 'main');
    run('young', 'symbolic-ref', 'HEAD', 'refs/heads/main');
    expect(await seen('young')).toStrictEqual({ push: 'origin/main', pull: 'origin/main', unsent: '0: ', elsewhere: 0, coming: '2: two, one', sent: '' });
  });

  it('without a branch, as in the middle of a rebase, nothing is sent, and what no server has is seen', async () => {
    copy('loose');
    run('loose', 'checkout', '-q', '--detach');
    commit('loose', 'three');
    expect(await seen('loose')).toStrictEqual({ push: 'nowhere', pull: 'nowhere', unsent: '1: three', elsewhere: 0, coming: '0: ', sent: 'two, one' });
    expect((await told('loose')).servers).toStrictEqual(['origin']);
  });

  it('in a second folder of the same repository, and in a copy that begins in the middle', async () => {
    copy('main folder');
    run('main folder', 'worktree', 'add', '-q', '../second', '-b', 'second');
    commit('second', 'three');
    run('second', 'fetch', '-q');
    expect(await seen('second')).toMatchObject({ push: 'origin/second, new', unsent: '1: three', sent: 'two, one' });
    run('.', 'clone', '-q', '--depth', '1', `file://${at('main folder-server').replaceAll('\\', '/')}`, 'shallow');
    commit('shallow', 'four');
    expect(await seen('shallow')).toMatchObject({ push: 'origin/main', unsent: '1: four', sent: 'two' });
    run('shallow', 'checkout', '-q', '-b', 'fix');
    // Git does not write down here where another branch is, not even after it was sent. So nobody says that it is new there.
    expect(await seen('shallow')).toMatchObject({ push: 'origin/fix, not known', unsent: '1: four', sent: 'two' });
    run('shallow', 'push', '-q', '-u', 'origin', 'fix');
    expect(await seen('shallow')).toMatchObject({ push: 'origin/fix, not known', pull: 'origin/fix, not known', unsent: '1: four' });
  });

  it('a branch that is linked with an address goes there, and nobody knows what lies there', async () => {
    copy('fork');
    run('fork', 'config', 'branch.main.remote', 'https://example.com/fork/shop.git');
    commit('fork', 'three');
    expect(await seen('fork')).toStrictEqual({ push: 'https://example.com/fork/shop.git/main, not known', pull: 'https://example.com/fork/shop.git/main, not known', unsent: '1: three', elsewhere: 0, coming: '0: ', sent: 'two, one' });
  });

  it('a commit says who, when and what, in whatever letters', async () => {
    copy('said');
    run('said', 'config', 'i18n.logOutputEncoding', 'windows-1251');
    commit('said', '\u041F\u043B\u0430\u043D \u2116 2');
    clock += 5000;
    const { unsent } = await told('said');
    expect(unsent.commits).toStrictEqual([{ id: run('said', 'rev-parse', 'HEAD'), title: '\u041F\u043B\u0430\u043D \u2116 2', author: 'Ann', agoMs: 5000 }]);
  });
});

describe('when a server has said something the last time', () => {
  it('nobody knows it of a fresh copy. A fetch that has brought nothing counts, and what was sent', async () => {
    copy('heard');
    run('.', 'clone', '-q', 'heard-server', 'heard-again');
    expect((await told('heard-again')).pull).toStrictEqual({ server: 'origin', isThere: true, saidAgoMs: null });
    const before = Date.now();
    run('heard-again', 'fetch', '-q');
    const { pull } = await tellHistory(await known('heard-again'), Date.now());
    expect(pull?.saidAgoMs).toBeLessThanOrEqual(Date.now() - before + 1000);
    commit('heard', 'three');
    run('heard', 'push', '-q');
    // Git writes the time of the person into its own log, and that is the one of this test.
    expect((await told('heard')).push).toStrictEqual({ server: 'origin', isThere: true, saidAgoMs: 0 });
  });

  it('what it has said of another branch, or another server, does not count', async () => {
    run('heard-again', 'checkout', '-q', '-b', 'other');
    expect((await told('heard-again')).pull).toStrictEqual({ server: 'origin', isThere: false, saidAgoMs: null });
    run('heard-again', 'checkout', '-q', 'main');
    run('heard-again', 'remote', 'add', 'copy', 'https://ann:secret@example.com/shop.git/');
    run('heard-again', 'config', 'branch.main.remote', 'copy');
    expect((await told('heard-again')).pull).toStrictEqual({ server: 'copy', isThere: false, saidAgoMs: null });
    run('heard-again', 'update-ref', 'refs/remotes/copy/main', 'HEAD');
    rmSync(at('heard-again/.git/logs/refs/remotes/copy'), { recursive: true });
    expect((await told('heard-again')).pull).toStrictEqual({ server: 'copy', isThere: true, saidAgoMs: null });
    writeFileSync(at('heard-again/.git/FETCH_HEAD'), `${'1'.repeat(40)}\t\tbranch 'main' of https://example.com/shop\n`);
    expect((await told('heard-again')).pull?.saidAgoMs).toBe(0);
  });
});

it('nothing is counted again as long as git says the same', async () => {
  copy('twice');
  const before = await known('twice');
  const asks = vi.spyOn(git, 'text');
  expect(await known('twice', before)).toBe(before);
  expect(asks).toHaveBeenCalledTimes(2);
  asks.mockRestore();
  run('twice', 'remote', 'rename', 'origin', 'shared');
  expect(await known('twice', before)).toMatchObject({ servers: ['shared'], push: { server: 'shared' } });
});

it('when git refuses nobody guesses', async () => {
  expect(await historyOf(git, root, { here: { branch: 'main', head: null }, before: null })).toStrictEqual({ refused: expect.stringContaining('not a git repository') as string });
  vi.spyOn(git, 'text').mockRejectedValueOnce(new Error('The disk is full.'));
  await expect(historyOf(git, root, { here: { branch: 'main', head: null }, before: null })).rejects.toThrow('The disk is full.');
});
