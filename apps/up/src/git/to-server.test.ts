import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NOBODY, at, begin, build, closeShops, commit, copy, goTo, numberOf, openShops, others, point, run, set, standsAt } from '../testing/shops';
import { git, near, pressed } from '../testing/trips';
import { AboutServers } from './about-servers';
import { type End, ToServer, type Trip } from './to-server';
import { PATIENT } from '../testing/patience';

vi.setConfig(PATIENT);

const MAIN = 'refs/heads/main';
const login = async (): Promise<null> => await Promise.resolve(null);
const server = new ToServer({ git, env: NOBODY, login });
/** One that lies beside, for what is not about fetching itself. */
const beside = new ToServer({ git: near, env: NOBODY, login });

beforeAll(openShops);
afterAll(closeShops);
afterEach(() => { vi.restoreAllMocks(); });

const failed = (words: RegExp): End => ({ state: 'failed', words: expect.stringMatching(words) as string });
const CHANGED = failed(/^This branch is another one now/u);
const read = (way: string): string => readFileSync(at(way), 'utf8');

describe('asking a server', () => {
  it('tells how much is new there, and that is written down', async () => {
    copy('asks');
    const about = new AboutServers();
    expect(await server.check(pressed('asks', { about }), ['origin'])).toStrictEqual({ state: 'done', words: 'Nothing new on origin/main.' });
    others('asks', 'main', 'theirs', 'more');
    expect(await server.check(pressed('asks'), ['origin'])).toStrictEqual({ state: 'done', words: '2 commits on origin/main are not here yet.' });
    expect([numberOf('asks', 'refs/remotes/origin/main'), about.saidAt('refs/remotes/origin/main')]).toStrictEqual([numberOf('asks-server', MAIN), expect.any(Number)]);
  });

  it('a branch that is not there is remembered, also when git still shows where it was', async () => {
    copy('gone');
    build('gone', [{ on: 'refs/heads/fix', from: `${MAIN}^0` }, { on: 'refs/remotes/origin/fix', from: `${MAIN}^0` }]);
    goTo('gone', 'refs/heads/fix');
    const about = new AboutServers();
    expect(await server.check(pressed('gone', { about }), ['origin'])).toStrictEqual({ state: 'done', words: 'origin has no branch fix yet.' });
    expect([about.isMissing('refs/remotes/origin/fix', numberOf('gone', 'refs/remotes/origin/fix')), about.isMissing('refs/remotes/origin/fix', '1a2b')]).toStrictEqual([true, false]);
  });

  it('the answer is about the branch that was shown, also when another one is there by then', async () => {
    copy('elsewhere');
    build('elsewhere', [{ on: 'refs/heads/old', from: `${MAIN}~1` }]);
    const trip = pressed('elsewhere', { hears: () => { goTo('elsewhere', 'refs/heads/old'); } });
    others('elsewhere', 'main', 'theirs');
    expect(await beside.check(trip, ['origin'])).toStrictEqual({ state: 'done', words: '1 commit on origin/main is not here yet.' });
    expect(standsAt('elsewhere').branch).toBe('old');
  });

  it('a branch that is new there is compared with the others, so it is asked which of them are gone', async () => {
    copy('new');
    build('new', [{ on: 'refs/heads/next', from: `${MAIN}^0` }, { on: 'refs/remotes/origin/squashed', from: `${MAIN}^0` }]);
    writeFileSync(at('new/.git/refs/remotes/origin/HEAD'), 'ref: refs/remotes/origin/main\n');
    goTo('new', 'refs/heads/next');
    const [about, squashed] = [new AboutServers(), numberOf('new', 'refs/remotes/origin/squashed')];
    const gone = (): readonly boolean[] => ['main', 'squashed', 'HEAD'].map((name) => about.isMissing(`refs/remotes/origin/${name}`, squashed));
    // When the server does not tell, the list goes by what git has.
    const go = near.go.bind(near);
    const mute = vi.spyOn(near, 'go').mockImplementation(async (folder, args, how) => await (args[0] === 'ls-remote' ? Promise.resolve({ refused: 'no' }) : go(folder, args, how)));
    expect(await beside.check(pressed('new', { about }), ['origin'])).toMatchObject({ state: 'done', words: 'origin has no branch next yet.' });
    expect(gone()).toStrictEqual([false, false, false]);
    mute.mockRestore();
    await beside.check(pressed('new', { about }), ['origin']);
    expect(gone()).toStrictEqual([false, true, false]);
    // Of the others nobody says that the server has just told where they stand.
    expect(about.saidAt('refs/remotes/origin/main')).toBeNull();
    point('new-server', 'refs/heads/squashed', squashed);
    await beside.check(pressed('new', { about }), ['origin']);
    expect(gone()).toStrictEqual([false, false, false]);
  });

  it('nobody is asked for tags: one that was moved there would refuse all of it', async () => {
    copy('tags');
    set('tags', 'remote "origin"', 'tagOpt = --tags');
    run('tags', 'tag', 'v1');
    others('tags', 'main', 'theirs');
    run('tags-server', 'tag', 'v1', 'main');
    run('tags-server', 'tag', 'v2', 'main');
    expect(await server.check(pressed('tags'), ['origin'])).toStrictEqual({ state: 'done', words: '1 commit on origin/main is not here yet.' });
    expect(run('tags', 'tag')).toBe('v1');
  });

  it('when git cannot count what has come nobody says that there is nothing', async () => {
    copy('broken');
    const text = near.text.bind(near);
    vi.spyOn(near, 'text').mockImplementation(async (folder, args, given) => await (args[0] === 'rev-list' ? Promise.resolve({ refused: 'git did not answer in 20 seconds.' }) : text(folder, args, given)));
    await expect(beside.check(pressed('broken'), ['origin'])).rejects.toThrow('git did not answer in 20 seconds.');
  });

  it('of two servers each is asked, and one that does not answer keeps nobody from hearing the other', async () => {
    copy('both');
    others('both', 'main', 'theirs');
    set('both', 'remote "mine"', `url = ${at('nowhere').replaceAll('\\', '/')}`);
    expect(await server.check(pressed('both'), ['mine', 'origin'])).toStrictEqual(failed(/^mine: .*nowhere[\s\S]*\n1 commit on origin\/main is not here yet\.$/u));
  });
});

describe('sending', () => {
  it('exactly the commits that were shown go there, and no newer one', async () => {
    copy('exact');
    commit('exact', 'three', 'four');
    const trip = pressed('exact');
    // An agent goes on while the person looks at the list.
    commit('exact', 'five');
    expect(await server.push(trip, 'origin')).toStrictEqual({ state: 'done', words: `Everything up to ${trip.shown.head?.slice(0, 7)} is on origin/main now.` });
    expect([numberOf('exact-server', MAIN), numberOf('exact', 'refs/remotes/origin/main')]).toStrictEqual([trip.shown.head, trip.shown.head]);
  });

  /** The list goes by this commit of the server. */
  const listed = (folder: string, theirs: string): Trip => pressed(folder, { shown: { ...standsAt(folder), theirs } as Trip['shown'] });
  const MOVED = failed(/^origin\/[a-z]+ is not where the list has shown it any more, so nothing was sent\. Check now tells where it is\.$/u);

  it('goes on from where the list has shown the server', async () => {
    copy('steady');
    commit('steady', 'three');
    expect(await server.push(listed('steady', numberOf('steady', 'refs/remotes/origin/main')), 'origin')).toMatchObject({ state: 'done' });
    build('steady', [{ on: 'refs/heads/next', title: 'four', from: `${MAIN}^0` }]);
    goTo('steady', 'refs/heads/next');
    expect(await server.push(listed('steady', ''), 'origin')).toMatchObject({ state: 'done' });
    expect(numberOf('steady-server', 'refs/heads/next')).toBe(numberOf('steady', 'refs/heads/next'));
  });

  it('when somebody has taken a commit back there it does not come again unseen, and neither does one go to a branch the list did not show', async () => {
    copy('back');
    const [theirs, before] = [numberOf('back', 'refs/remotes/origin/main'), run('back', 'rev-parse', 'refs/remotes/origin/main~1')];
    point('back-server', MAIN, before);
    commit('back', 'three');
    expect(await server.push(listed('back', theirs), 'origin')).toStrictEqual(MOVED);
    build('back', [{ on: 'refs/heads/next', from: `${MAIN}^0` }]);
    goTo('back', 'refs/heads/next');
    point('back-server', 'refs/heads/next', before);
    expect(await server.push(listed('back', ''), 'origin')).toStrictEqual(MOVED);
    expect([numberOf('back-server', MAIN), numberOf('back-server', 'refs/heads/next')]).toStrictEqual([before, before]);
  });

  it('when the list did not know that other branches are gone there, it is looked at again before a new one goes', async () => {
    copy('squash');
    build('squash', [{ on: 'refs/heads/next', title: 'three', from: `${MAIN}^0` }, { on: 'refs/remotes/origin/squashed', from: 'refs/heads/next' }, { on: 'refs/heads/next', title: 'four' }]);
    goTo('squash', 'refs/heads/next');
    const trip = { ...listed('squash', ''), about: new AboutServers() };
    expect(await server.push(trip, 'origin')).toStrictEqual(failed(/^Other branches are gone from origin, and the list did not know that\. It shows now all that would be sent: look at it again\.$/u));
    expect(existsSync(at('squash-server/refs/heads/next'))).toBe(false);
    expect(await server.push(trip, 'origin')).toMatchObject({ state: 'done' });
    expect(numberOf('squash-server', 'refs/heads/next')).toBe(numberOf('squash', 'refs/heads/next'));
  });

  it.each([
    ['the server does not tell which branches it has', 'ls-remote', 1],
    ['git does not tell which branches of the servers it knows', 'refs/remotes/', 1],
    ['git does not tell which of them are of this server', 'refs/remotes/origin/', 1],
    ['git cannot count what would go', 'rev-list', 1],
    ['git cannot count it again', 'rev-list', 2],
  ])('when %s nothing goes to a branch that is new there, and it is said why', async (_case, word, which) => {
    const folder = `mute-${word.replaceAll('/', '')}-${which}`;
    copy(folder);
    build(folder, [{ on: 'refs/heads/next', title: 'three', from: `${MAIN}^0` }]);
    goTo(folder, 'refs/heads/next');
    const [text, go] = [near.text.bind(near), near.go.bind(near)];
    let asked = 0;
    const isMute = (args: readonly string[]): boolean => { asked += args.includes(word) ? 1 : 0; return args.includes(word) && asked === which; };
    vi.spyOn(near, 'text').mockImplementation(async (...given) => await (isMute(given[1]) ? Promise.resolve({ refused: 'fatal: no answer' }) : text(...given)));
    vi.spyOn(near, 'go').mockImplementation(async (...given) => await (isMute(given[1]) ? Promise.resolve({ refused: 'fatal: no answer' }) : go(...given)));
    expect(await beside.push(listed(folder, ''), 'origin')).toStrictEqual(failed(/^Nothing was sent: nobody could tell whether other branches are gone from origin, and then more would go than the list has shown\.\nfatal: no answer/u));
    expect(existsSync(at(`${folder}-server/refs/heads/next`))).toBe(false);
  });

  it('what the list has shown of the server is never thrown away there', async () => {
    copy('parted');
    others('parted', 'main', 'theirs');
    run('parted', 'fetch', '-q');
    commit('parted', 'three');
    const theirs = numberOf('parted-server', MAIN);
    expect(await server.push(listed('parted', theirs), 'origin')).toStrictEqual(failed(/^origin\/main and this branch have gone apart, so it would refuse these commits\./u));
    expect(numberOf('parted-server', MAIN)).toBe(theirs);
  });

  it('when what was shown is not in the branch any more, or another branch is there, nothing is sent', async () => {
    copy('rewritten');
    commit('rewritten', 'three');
    const trip = pressed('rewritten');
    build('rewritten', [{ on: 'refs/heads/other', title: 'three again', from: 'refs/remotes/origin/main^0' }]);
    goTo('rewritten', 'refs/heads/other');
    expect(await server.push(trip, 'origin')).toStrictEqual(CHANGED);
    goTo('rewritten', MAIN);
    point('rewritten', MAIN, numberOf('rewritten', 'refs/heads/other'));
    expect(await server.push(trip, 'origin')).toStrictEqual(CHANGED);
    expect(numberOf('rewritten-server', MAIN)).toBe(numberOf('rewritten', 'refs/remotes/origin/main'));
  });

  it('a branch that was begun from another one goes to a branch of its own name, and what it is linked with stays', async () => {
    copy('own');
    set('own', 'branch "fix/limit"', 'remote = origin', 'merge = refs/heads/main');
    build('own', [{ on: 'refs/heads/fix/limit', title: 'fixed', from: `${MAIN}^0` }]);
    goTo('own', 'refs/heads/fix/limit');
    const about = new AboutServers();
    about.hear('refs/remotes/origin/fix/limit', false);
    expect(await server.push(pressed('own', { about }), 'origin')).toMatchObject({ state: 'done' });
    expect([numberOf('own-server', MAIN), numberOf('own-server', 'refs/heads/fix/limit')]).toStrictEqual([numberOf('own', MAIN), numberOf('own', 'refs/heads/fix/limit')]);
    expect([run('own', 'config', 'branch.fix/limit.merge'), about.isMissing('refs/remotes/origin/fix/limit', '')]).toStrictEqual(['refs/heads/main', false]);
  });

  it('one that is linked with nothing is linked with where it went', async () => {
    copy('free');
    build('free', [{ on: 'refs/heads/fix', title: 'fixed', from: `${MAIN}^0` }]);
    goTo('free', 'refs/heads/fix');
    expect(await server.push(pressed('free'), 'origin')).toMatchObject({ state: 'done' });
    expect(run('free', 'config', '--get-regexp', '^branch.fix')).toBe('branch.fix.remote origin\nbranch.fix.merge refs/heads/fix');
  });

  it('but not with another server than the one it comes from', async () => {
    copy('forked');
    begin('forked-mine', 'server');
    set('forked', 'remote "mine"', `url = ${at('forked-mine').replaceAll('\\', '/')}`, 'fetch = +refs/heads/*:refs/remotes/mine/*');
    build('forked', [{ on: 'refs/heads/fix', title: 'fixed', from: `${MAIN}^0` }]);
    goTo('forked', 'refs/heads/fix');
    expect(await server.push(pressed('forked'), 'mine')).toMatchObject({ state: 'done' });
    expect(read('forked/.git/config')).not.toContain('branch "fix"');
  });

  it('when the name of a branch that is gone stands in the way it is said how to take that away', async () => {
    copy('blocked');
    build('blocked', [{ on: 'refs/remotes/origin/fix', from: `${MAIN}^0` }, { on: 'refs/heads/fix/one', title: 'fixed', from: `${MAIN}^0` }]);
    goTo('blocked', 'refs/heads/fix/one');
    expect(await server.push(pressed('blocked'), 'origin')).toStrictEqual({ state: 'done', words: expect.stringMatching(/ is on origin\/fix\/one now\. Git cannot write that down here: .*: git remote prune origin$/u) as string });
    expect(numberOf('blocked-server', 'refs/heads/fix/one')).toBe(numberOf('blocked', 'refs/heads/fix/one'));
  });

  it('when git does not tell what it is set to nobody goes anywhere', async () => {
    copy('silent');
    commit('silent', 'three');
    const before = numberOf('silent-server', MAIN);
    vi.spyOn(git, 'text').mockResolvedValue({ refused: 'git did not answer in 20 seconds.' });
    expect(await server.push(pressed('silent'), 'origin')).toStrictEqual(failed(/^git did not answer in 20 seconds\.$/u));
    expect(numberOf('silent-server', MAIN)).toBe(before);
  });

  it('git is asked once for all it is set to: every question starts a program. A link that somebody makes while the commits are on their way stays all the same', async () => {
    copy('few');
    build('few', [{ on: 'refs/heads/fix', title: 'fixed', from: `${MAIN}^0` }]);
    goTo('few', 'refs/heads/fix');
    const [asks, go] = [vi.spyOn(git, 'text'), git.go.bind(git)];
    vi.spyOn(git, 'go').mockImplementation(async (folder, args, how) => { if (args[0] === 'push') set('few', 'branch "fix"', 'remote = theirs', 'merge = refs/heads/main'); return await go(folder, args, how); });
    expect(await server.push(pressed('few'), 'origin')).toMatchObject({ state: 'done' });
    expect(asks.mock.calls.map(([, [first]]) => first)).toStrictEqual(['config', 'for-each-ref', 'config', 'rev-parse']);
    expect(run('few', 'config', 'branch.fix.remote')).toBe('theirs');
  });

  it('one that is linked with the same name on another server stays so, and tags stay here', async () => {
    copy('linked');
    begin('linked-mine', 'server');
    set('linked', 'remote "mine"', `url = ${at('linked-mine').replaceAll('\\', '/')}`, 'fetch = +refs/heads/*:refs/remotes/mine/*');
    set('linked', 'push', 'followTags = true');
    run('linked', 'tag', '-a', 'v1', '-m', 'v1');
    expect(await server.push(pressed('linked'), 'mine')).toMatchObject({ state: 'done' });
    expect([run('linked', 'config', 'branch.main.remote'), run('linked-mine', 'tag')]).toStrictEqual(['origin', '']);
  });

  it('in a copy that follows only one branch it is known here afterwards', async () => {
    copy('narrow');
    writeFileSync(at('narrow/.git/config'), read('narrow/.git/config').replace('refs/heads/*:refs/remotes/origin/*', 'refs/heads/main:refs/remotes/origin/main'));
    build('narrow', [{ on: 'refs/heads/fix', title: 'fixed', from: `${MAIN}^0` }]);
    goTo('narrow', 'refs/heads/fix');
    expect(await server.push(pressed('narrow'), 'origin')).toMatchObject({ state: 'done' });
    expect(numberOf('narrow', 'refs/remotes/origin/fix')).toBe(numberOf('narrow', 'refs/heads/fix'));
  });

  it('what the server has against it is told in the words of git', async () => {
    copy('behind');
    others('behind', 'main', 'theirs');
    commit('behind', 'three');
    expect(await server.push(pressed('behind'), 'origin')).toStrictEqual(failed(/\[rejected\][\s\S]*fetch first/u));
  });

  it('and what a hook of the person has, while it says it', async () => {
    copy('hook');
    commit('hook', 'three');
    mkdirSync(at('hook/.git/hooks'));
    writeFileSync(at('hook/.git/hooks/pre-push'), '#!/bin/sh\necho "FAIL a.test.ts"\necho "the tests are red" >&2\nexit 1\n', { mode: 0o755 });
    const heard: string[] = [];
    expect(await server.push(pressed('hook', { hears: (piece) => { heard.push(piece); } }), 'origin')).toStrictEqual(failed(/^(?=[\s\S]*FAIL a\.test\.ts\n)(?=[\s\S]*the tests are red\n)[\s\S]*error: failed to push/u));
    expect([heard.join(''), numberOf('hook-server', MAIN)]).toStrictEqual([expect.stringContaining('the tests are red'), numberOf('hook', 'refs/remotes/origin/main')]);
  });

  it('before the first commit there is nothing to send', async () => {
    begin('young');
    expect(await server.push(pressed('young'), 'origin')).toStrictEqual(CHANGED);
  });
});
