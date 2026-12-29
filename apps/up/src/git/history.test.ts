import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { History } from '@gripterm/protocol';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AboutServers } from './about-servers';
import { Git } from './git';
import { type KnownHistory, historyOf, tellHistory } from './history';
import { NOBODY, at, begin, build, closeShops, commit, copy, fetched, goTo, now, numberOf, openShops, others, run, set, standsAt, wait } from '../testing/shops';
import { PATIENT } from '../testing/patience';

vi.setConfig(PATIENT);

const git = new Git({ find: async () => await Promise.resolve('git'), env: NOBODY });

beforeAll(openShops);
afterAll(closeShops);

async function known(folder: string, before: KnownHistory | null = null): Promise<KnownHistory> {
  const found = await historyOf(git, at(folder), { here: standsAt(folder), before });
  if ('refused' in found) throw new Error(found.refused);
  return found;
}
const told = async (folder: string): Promise<History> => await tellHistory(await known(folder), now());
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
    commit('quick', 'three', 'four');
    const text = git.text.bind(git);
    const asks = vi.spyOn(git, 'text').mockImplementation(async (folder, args, given) => (args[1] === '--boundary' ? await Promise.resolve(`${numberOf('quick', 'refs/heads/main')}\n`) : await text(folder, args, given)));
    expect(await seen('quick')).toMatchObject({ unsent: '2: four, three', elsewhere: 0 });
    asks.mockRestore();
  });

  it('one that was begun from a branch of the server is new there, and its link does not count', async () => {
    copy('fresh');
    set('fresh', 'branch "fix/limit"', 'remote = origin', 'merge = refs/heads/main');
    build('fresh', [{ on: 'refs/heads/fix/limit', title: 'fixed', from: 'refs/remotes/origin/main^0' }]);
    goTo('fresh', 'refs/heads/fix/limit');
    expect(await seen('fresh')).toStrictEqual({ push: 'origin/fix/limit, new', pull: 'origin/fix/limit, new', unsent: '1: fixed', elsewhere: 0, coming: '0: ', sent: 'two, one' });
  });

  it('after a merge everything it has brought, and what another branch of the server has already is counted', async () => {
    copy('merged');
    const [main, side] = ['refs/heads/main', 'refs/heads/side'];
    build('merged', [
      { on: side, title: 'side one', from: `${main}~1` }, { on: side, title: 'side two' }, { on: 'refs/remotes/origin/side', from: side }, { on: side, title: 'side three' },
      { on: main, title: 'three', from: `${main}^0` }, { on: main, title: 'together', merge: side },
    ]);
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
    set('two', 'remote "mine"', `url = ${at('two-mine').replaceAll('\\', '/')}`, 'fetch = +refs/heads/*:refs/remotes/mine/*');
    set('two', 'remote', 'pushDefault = mine');
    commit('two', 'three');
    expect(await seen('two')).toStrictEqual({ push: 'mine/main, new', pull: 'origin/main', unsent: '1: three', elsewhere: 2, coming: '0: ', sent: '' });
    build('two', [{ on: 'refs/remotes/mine/main', from: 'refs/heads/main~1' }]);
    expect(await seen('two')).toStrictEqual({ push: 'mine/main', pull: 'origin/main', unsent: '1: three', elsewhere: 0, coming: '0: ', sent: 'two, one' });
  });

  it('before the first commit there may be some on the server', async () => {
    copy('young');
    rmSync(at('young/.git/refs/heads/main'));
    expect(await seen('young')).toStrictEqual({ push: 'origin/main', pull: 'origin/main', unsent: '0: ', elsewhere: 0, coming: '2: two, one', sent: '' });
  });

  it('without a branch, as in the middle of a rebase, nothing is sent, and what no server has is seen', async () => {
    copy('loose');
    commit('loose', 'three');
    goTo('loose', numberOf('loose', 'refs/heads/main'));
    expect(await seen('loose')).toStrictEqual({ push: 'nowhere', pull: 'nowhere', unsent: '1: three', elsewhere: 0, coming: '0: ', sent: 'two, one' });
  });

  it('in a second folder of the same repository, which has its own branch and hears by itself', async () => {
    copy('main folder');
    run('main folder', 'worktree', 'add', '-q', '../second', '-b', 'second');
    commit('second', 'three');
    build('main folder', [{ on: 'refs/remotes/origin/second', from: 'refs/heads/second~1' }]);
    rmSync(at('main folder/.git/logs'), { recursive: true });
    writeFileSync(at('main folder/.git/worktrees/second/FETCH_HEAD'), `${'1'.repeat(40)}\t\tbranch 'second' of ${at('main folder-server').replaceAll('\\', '/')}\n`);
    expect(await told('second')).toMatchObject({ push: { server: 'origin', isThere: true }, pull: { saidAgoMs: 0 }, unsent: { inAll: 1, commits: [{ title: 'three' }] }, sent: [{ title: 'two' }, { title: 'one' }] });
  });

  it('in a copy that begins in the middle', async () => {
    copy('whole');
    run('.', 'clone', '-q', '--depth', '1', `file://${at('whole-server').replaceAll('\\', '/')}`, 'shallow');
    commit('shallow', 'four');
    expect(await seen('shallow')).toMatchObject({ push: 'origin/main', unsent: '1: four', sent: 'two' });
  });

  it('a copy that follows only one branch does not know what of another one is there, and does not call it new', async () => {
    copy('narrow');
    const config = at('narrow/.git/config');
    writeFileSync(config, readFileSync(config, 'utf8').replace('refs/heads/*:refs/remotes/origin/*', 'refs/heads/main:refs/remotes/origin/main'));
    build('narrow', [{ on: 'refs/heads/fix', title: 'fixed', from: 'refs/heads/main^0' }]);
    goTo('narrow', 'refs/heads/fix');
    expect(await seen('narrow')).toMatchObject({ push: 'origin/fix, not known', pull: 'origin/fix, not known', unsent: '1: fixed', sent: 'two, one' });
  });

  it('a branch that is linked with an address goes there, and nobody knows what lies there', async () => {
    copy('fork');
    set('fork', 'branch "main"', 'remote = https://example.com/fork/shop.git');
    commit('fork', 'three');
    expect(await seen('fork')).toStrictEqual({ push: 'https://example.com/fork/shop.git/main, not known', pull: 'https://example.com/fork/shop.git/main, not known', unsent: '1: three', elsewhere: 0, coming: '0: ', sent: 'two, one' });
  });

  it('a commit says who, when and what, in whatever letters', async () => {
    copy('said');
    set('said', 'i18n', 'logOutputEncoding = windows-1251');
    commit('said', '\u041F\u043B\u0430\u043D \u2116 2');
    wait(5000);
    const { unsent, servers } = await told('said');
    expect(unsent.commits).toStrictEqual([{ id: numberOf('said', 'refs/heads/main'), title: '\u041F\u043B\u0430\u043D \u2116 2', author: 'Ann', agoMs: 5000 }]);
    expect(servers).toStrictEqual(['origin']);
  });
});

describe('what a server has said to this window', () => {
  it('counts more than what git still shows, and so does a server the person has chosen', async () => {
    copy('window');
    set('window', 'remote "mine"', 'url = https://example.com/shop.git', 'fetch = +refs/heads/*:refs/remotes/mine/*');
    // A copy that was made by `git clone` has this one. It goes on to show what is gone.
    writeFileSync(at('window/.git/refs/remotes/origin/HEAD'), 'ref: refs/remotes/origin/main\n');
    const about = new AboutServers();
    const all: KnownHistory[] = [];
    const look = async (): Promise<History> => {
      const found = await historyOf(git, at('window'), { here: standsAt('window'), before: all.at(-1) ?? null, about });
      if ('refused' in found) throw new Error(found.refused);
      all.push(found);
      return await tellHistory(found, Date.now(), about);
    };
    const before = Date.now();
    about.hear('refs/remotes/origin/main', false, numberOf('window', 'refs/remotes/origin/main'));
    const { push, unsent, elsewhere } = await look();
    // What only that branch has held lies on no server any more.
    expect([push?.isThere, (push?.saidAgoMs ?? Infinity) <= Date.now() - before, unsent.inAll, elsewhere]).toStrictEqual([false, true, 2, 0]);
    about.choose('main', 'push', 'mine');
    expect(await look()).toMatchObject({ push: { server: 'mine', isThere: false, saidAgoMs: null }, pull: { server: 'origin', isThere: false }, unsent: { inAll: 2 }, elsewhere: 0 });
    // Somebody sends it in a terminal, and nobody has told this window.
    commit('window', 'three');
    build('window', [{ on: 'refs/remotes/origin/main', from: 'refs/heads/main^0' }]);
    expect(await look()).toMatchObject({ pull: { server: 'origin', isThere: true } });
    // And there it is taken away once more.
    about.hear('refs/remotes/origin/main', false, numberOf('window', 'refs/remotes/origin/main'));
    expect(await look()).toMatchObject({ pull: { server: 'origin', isThere: false } });
  });
});

describe('when a server has said something the last time', () => {
  it('nobody knows it of a fresh copy. A fetch that has brought nothing counts', async () => {
    copy('heard');
    rmSync(at('heard/.git/logs'), { recursive: true });
    expect((await told('heard')).pull).toStrictEqual({ server: 'origin', isThere: true, head: numberOf('heard', 'refs/heads/main'), saidAgoMs: null });
    const before = Date.now();
    run('heard', 'fetch', '-q');
    const { pull } = await tellHistory(await known('heard'), Date.now());
    expect(pull?.saidAgoMs).toBeLessThanOrEqual(Date.now() - before + 1000);
  });

  it('what was sent counts too', async () => {
    copy('sends');
    commit('sends', 'three');
    run('sends', 'push', '-q');
    // Git writes the time of the person into its own log, and that is the one of this test.
    expect((await told('sends')).push).toStrictEqual({ server: 'origin', isThere: true, head: numberOf('sends', 'refs/heads/main'), saidAgoMs: 0 });
  });

  it.each<[string, readonly string[], boolean]>([
    ['the same place by another way', ['url = https://example.com/ann/shop.git', 'pushurl = git@example.com:ann/Shop'], true],
    ['the same place at a door of its own', ['url = https://example.com/ann/shop', 'pushurl = ssh://git@example.com:2222/ann/shop.git'], true],
    ['another place', ['url = https://example.com/shop.git', 'pushurl = git@example.com:ann/shop.git'], false],
    ['two places', ['url = https://example.com/shop.git', 'url = https://example.org/shop.git'], false],
  ])('nobody knows where what is sent arrives when it goes to another place: %s', async (what, lines, isKnown) => {
    const name = what.replaceAll(' ', '-');
    copy(name);
    const config = at(`${name}/.git/config`);
    writeFileSync(config, readFileSync(config, 'utf8').replace(/url = .*/u, lines.join('\n\t')));
    const { push, pull } = await told(name);
    expect([push?.isThere, push?.head !== undefined, pull?.head]).toStrictEqual([true, isKnown, numberOf(name, 'refs/heads/main')]);
  });

  it('what it has said of another branch, or another server, does not count', async () => {
    copy('others');
    const [server, today] = [at('others-server').replaceAll('\\', '/'), Date.now()];
    fetched('others', 'main', server);
    build('others', [{ on: 'refs/heads/other', from: 'refs/heads/main^0' }, { on: 'refs/remotes/copy/main', from: 'refs/heads/main^0' }]);
    rmSync(at('others/.git/logs'), { recursive: true });
    const saidAgo = async (): Promise<number | null | undefined> => (await tellHistory(await known('others'), today)).pull?.saidAgoMs;
    goTo('others', 'refs/heads/other');
    expect(await saidAgo()).toBeNull();
    goTo('others', 'refs/heads/main');
    set('others', 'remote "copy"', 'url = https://ann:secret@example.com/shop.git/', 'fetch = +refs/heads/*:refs/remotes/copy/*');
    set('others', 'branch "main"', 'remote = copy');
    expect(await saidAgo()).toBeNull();
    fetched('others', 'main', 'https://example.com/shop');
    expect(await saidAgo()).toBe(0);
  });
});

it('git is asked no more than it has to be: every question starts a program', async () => {
  copy('few');
  const asks = vi.spyOn(git, 'text');
  await known('few');
  expect(asks).toHaveBeenCalledTimes(6);
  asks.mockRestore();
});

it('an address that git turns into another one is known by that one', async () => {
  copy('turned');
  const config = at('turned/.git/config');
  writeFileSync(config, readFileSync(config, 'utf8').replace(/url = .*/u, 'url = shop:shop.git'));
  set('turned', 'url "https://example.com/"', 'insteadOf = shop:');
  rmSync(at('turned/.git/logs'), { recursive: true });
  fetched('turned', 'main', 'https://example.com/shop');
  expect((await told('turned')).pull).toStrictEqual({ server: 'origin', isThere: true, head: numberOf('turned', 'refs/heads/main'), saidAgoMs: 0 });
});

it('nothing is counted again as long as git says the same', async () => {
  copy('twice');
  const before = await known('twice');
  const asks = vi.spyOn(git, 'text');
  expect(await known('twice', before)).toBe(before);
  expect(asks).toHaveBeenCalledTimes(2);
  asks.mockRestore();
  set('twice', 'remote "shared"', 'url = https://example.com/shop.git');
  set('twice', 'branch "main"', 'remote = shared');
  expect(await known('twice', before)).toMatchObject({ servers: ['origin', 'shared'], push: { server: 'shared' } });
});

it('when git refuses nobody guesses', async () => {
  expect(await historyOf(git, at('.'), { here: { branch: 'main', head: null }, before: null })).toStrictEqual({ refused: expect.stringContaining('not a git repository') as string });
  vi.spyOn(git, 'text').mockRejectedValueOnce(new Error('The disk is full.'));
  await expect(historyOf(git, at('.'), { here: { branch: 'main', head: null }, before: null })).rejects.toThrow('The disk is full.');
});
