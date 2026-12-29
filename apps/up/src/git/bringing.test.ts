import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FullEnv } from '../programs/environment';
import { NOBODY, at, begin, build, changed, closeShops, commit, copy, give, goTo, numberOf, openShops, others, run, save, set, standsAt } from '../testing/shops';
import { git, pressed } from '../testing/trips';
import { type End, ToServer, takesLarge } from './to-server';

const MAIN = 'refs/heads/main';
const server = new ToServer({ git, env: NOBODY, login: async () => await Promise.resolve(null) });

beforeAll(openShops);
afterAll(closeShops);
afterEach(() => { vi.restoreAllMocks(); });

const PLAIN = { isSure: false, works: () => false, merges: () => undefined };
const failed = (words: RegExp): End => ({ state: 'failed', words: expect.stringMatching(words) as string });
const CHANGED = failed(/^This branch is another one now/u);
const read = (way: string): string => readFileSync(at(way), 'utf8');

describe('fetching', () => {
  it('everything that is there comes, and what is not committed stays as it is, however git is set', async () => {
    changed('comes', { 'a.txt': 'two\n' });
    set('comes', 'merge', 'autoStash = true');
    set('comes', 'branch "main"', 'mergeOptions = --squash');
    set('comes', 'pull', 'twohead = ours');
    writeFileSync(at('comes/b.txt'), 'mine\n');
    expect(await server.pull(pressed('comes'), 'origin', PLAIN)).toStrictEqual({ state: 'done', words: '1 commit has come from origin/main.' });
    expect([read('comes/a.txt'), read('comes/b.txt'), run('comes', 'stash', 'list')]).toStrictEqual(['two\n', 'mine\n', '']);
  });

  it('when there is nothing new it is said, and nothing is changed', async () => {
    copy('same');
    expect(await server.pull(pressed('same'), 'origin', { ...PLAIN, merges: () => { throw new Error('Nobody merges.'); } })).toStrictEqual({ state: 'done', words: 'Nothing new on origin/main.' });
  });

  it('two branches that have gone apart are not brought together here', async () => {
    copy('apart');
    others('apart', 'main', 'theirs', 'more');
    commit('apart', 'three');
    const { head } = standsAt('apart');
    expect(await server.pull(pressed('apart'), 'origin', PLAIN)).toStrictEqual(failed(/^origin\/main and this branch have gone apart: 2 commits there and 1 here\. Nothing was changed\./u));
    expect(standsAt('apart').head).toBe(head);
  });

  it('while an agent works there the person is asked once more, and then it comes', async () => {
    copy('busy');
    others('busy', 'main', 'theirs');
    const [how, { head }] = [{ ...PLAIN, works: () => true }, standsAt('busy')];
    expect(await server.pull(pressed('busy'), 'origin', how)).toStrictEqual({ state: 'asks', words: expect.stringMatching(/^1 commit can come from origin\/main, but an agent works/u) as string });
    expect(standsAt('busy').head).toBe(head);
    expect(await server.pull(pressed('busy'), 'origin', { ...how, isSure: true })).toMatchObject({ state: 'done' });
    expect(standsAt('busy').head).toBe(numberOf('busy-server', MAIN));
  });

  it('when the branch is another one by the time everything is here nothing is changed', async () => {
    copy('meanwhile');
    others('meanwhile', 'main', 'theirs');
    build('meanwhile', [{ on: 'refs/heads/other', from: `${MAIN}^0` }]);
    const trip = pressed('meanwhile', { hears: () => { goTo('meanwhile', 'refs/heads/other'); } });
    expect(await server.pull(trip, 'origin', PLAIN)).toStrictEqual(CHANGED);
    expect(numberOf('meanwhile', 'refs/heads/other')).toBe(numberOf('meanwhile', MAIN));
  });

  it('a server may have no such branch', async () => {
    copy('empty');
    build('empty', [{ on: 'refs/heads/fix', from: `${MAIN}^0` }]);
    goTo('empty', 'refs/heads/fix');
    expect(await server.pull(pressed('empty'), 'origin', PLAIN)).toStrictEqual({ state: 'done', words: 'origin has no branch fix yet.' });
  });

  it('exactly what was looked at comes, also when somebody else fetches more meanwhile', async () => {
    copy('steady');
    others('steady', 'main', 'theirs');
    const looked = numberOf('steady-server', MAIN);
    const how = { ...PLAIN, works: (): boolean => { others('steady', 'main', 'later'); run('steady', 'fetch', '-q'); return false; } };
    expect(await server.pull(pressed('steady'), 'origin', how)).toMatchObject({ state: 'done', words: '1 commit has come from origin/main.' });
    expect([standsAt('steady').head, numberOf('steady', 'refs/remotes/origin/main') === looked]).toStrictEqual([looked, false]);
  });

  it('into a repository without a commit everything comes', async () => {
    copy('full');
    begin('fresh');
    set('fresh', 'remote "origin"', `url = ${at('full-server').replaceAll('\\', '/')}`, 'fetch = +refs/heads/*:refs/remotes/origin/*');
    expect(await server.pull(pressed('fresh'), 'origin', PLAIN)).toStrictEqual({ state: 'done', words: '2 commits have come from origin/main.' });
    expect(standsAt('fresh').head).toBe(numberOf('full-server', MAIN));
  });

  it('and nothing, when somebody has made the first commit there meanwhile', async () => {
    copy('first-of-all');
    begin('not-empty');
    set('not-empty', 'remote "origin"', `url = ${at('first-of-all-server').replaceAll('\\', '/')}`, 'fetch = +refs/heads/*:refs/remotes/origin/*');
    const trip = pressed('not-empty');
    commit('not-empty', 'mine');
    expect(await server.pull(trip, 'origin', PLAIN)).toStrictEqual(CHANGED);
  });

  it('in a copy that is not whole the texts come first, so that the merge asks nobody', async () => {
    copy('partial');
    save('partial', 'files', { 'a.txt': 'one\n' });
    give('partial');
    set('partial-server', 'uploadpack', 'allowFilter = true', 'allowAnySHA1InWant = true');
    run('.', 'clone', '-q', '--filter=blob:none', `file://${at('partial-server').replaceAll('\\', '/')}`, 'partial-copy');
    save('partial', 'more', { 'a.txt': 'two\n', 'c.txt': 'three\n' });
    give('partial');
    expect(await server.pull(pressed('partial-copy'), 'origin', { ...PLAIN, merges: () => { renameSync(at('partial-server'), at('nobody-is-there')); } })).toMatchObject({ state: 'done' });
    expect([read('partial-copy/a.txt'), read('partial-copy/c.txt')]).toStrictEqual(['two\n', 'three\n']);
  });

  it('also when nothing is here yet', async () => {
    begin('newborn-server', 'server');
    set('newborn-server', 'uploadpack', 'allowFilter = true', 'allowAnySHA1InWant = true');
    run('.', 'clone', '-q', '--filter=blob:none', `file://${at('newborn-server').replaceAll('\\', '/')}`, 'newborn-copy');
    begin('newborn');
    save('newborn', 'files', { 'a.txt': 'one\n' });
    give('newborn');
    expect(await server.pull(pressed('newborn-copy'), 'origin', { ...PLAIN, merges: () => { renameSync(at('newborn-server'), at('nobody-is-there-now')); } })).toMatchObject({ state: 'done' });
    expect(read('newborn-copy/a.txt')).toBe('one\n');
  });

  it('and when they do not come nothing is changed', async () => {
    copy('half');
    others('half', 'main', 'theirs');
    set('half', 'remote "origin"', 'promisor = true');
    const [go, { head }] = [git.go.bind(git), standsAt('half')];
    vi.spyOn(git, 'go').mockImplementation(async (folder, args, how) => await (args[0] === 'diff' ? Promise.resolve({ refused: 'fatal: could not fetch 1a2b from promisor remote' }) : go(folder, args, how)));
    expect(await server.pull(pressed('half'), 'origin', PLAIN)).toStrictEqual(failed(/^fatal: could not fetch 1a2b from promisor remote$/u));
    expect(standsAt('half').head).toBe(head);
  });

  const COMES: End = { state: 'done', words: '1 commit has come from origin/main.' };
  const FILTER = 'smudge = git-lfs smudge -- %f';
  it.each<[string, { readonly refused?: string; readonly filter?: string; readonly env?: FullEnv }, End, readonly string[]]>([
    ['they come before the merge', { refused: 'fatal: no such file', filter: FILTER }, failed(/^fatal: no such file$/u), ['fetch', 'grep', 'lfs']],
    ['without Git LFS here they are only named', { refused: "git: 'lfs' is not a git command. See 'git --help'.", filter: FILTER }, COMES, ['fetch', 'grep', 'lfs', 'merge']],
    ['nobody goes for them when git does not know their filter', {}, COMES, ['fetch', 'merge']],
    ['nor when the person has told it to leave them', { filter: 'process = git-lfs filter-process --skip' }, COMES, ['fetch', 'merge']],
    ['nor when they have told it so for this moment', { filter: FILTER, env: { GIT_LFS_SKIP_SMUDGE: '1' } }, COMES, ['fetch', 'merge']],
  ])('of large files that Git LFS keeps: %s', async (what, { refused = 'no', filter, env }, end, calls) => {
    const name = what.replaceAll(' ', '-');
    changed(name, { '.gitattributes': '*.big filter=lfs diff=lfs merge=lfs -text\n' });
    if (filter !== undefined) set(name, 'filter "lfs"', filter);
    const [go, asked]: [typeof git.go, string[]] = [git.go.bind(git), []];
    vi.spyOn(git, 'go').mockImplementation(async (folder, args, how) => { asked.push(args[0] ?? ''); return await (args[0] === 'lfs' ? Promise.resolve({ refused }) : go(folder, args, how)); });
    expect(await new ToServer({ git, env: { ...NOBODY, ...env }, login: async () => await Promise.resolve(null) }).pull(pressed(name), 'origin', PLAIN)).toStrictEqual(end);
    expect(asked).toStrictEqual(calls);
  });

  it.each<[string, Readonly<Record<string, string>>, FullEnv, boolean]>([
    ['when git gives them to Git LFS', { smudge: 'git-lfs smudge -- %f', process: 'git-lfs filter-process' }, {}, true],
    ['not when git does not know its filter', {}, {}, false],
    ['nor when the person has told it to leave them', { smudge: 'git-lfs smudge --skip -- %f', process: 'git-lfs filter-process --skip' }, {}, false],
    ['nor when they have told it so for this moment', { smudge: 'git-lfs smudge -- %f' }, { GIT_LFS_SKIP_SMUDGE: '1' }, false],
    ['a no for this moment is none', { smudge: 'git-lfs smudge -- %f' }, { GIT_LFS_SKIP_SMUDGE: '0' }, true],
  ])('somebody goes for them %s', (_what, filters, env, isTaken) => {
    expect(takesLarge(new Map(Object.entries(filters).map(([name, filter]) => [`filter.lfs.${name}`, [filter]])), env)).toBe(isTaken);
  });

  it('when git does not say where the server is nothing is merged', async () => {
    copy('mute');
    others('mute', 'main', 'theirs');
    const [text, { head }] = [git.text.bind(git), standsAt('mute')];
    vi.spyOn(git, 'text').mockImplementation(async (folder, args, given) => await (args[0] === 'rev-parse' ? Promise.resolve({ refused: 'git did not answer in 20 seconds.' }) : text(folder, args, given)));
    expect(await server.pull(pressed('mute'), 'origin', PLAIN)).toStrictEqual(failed(/^git did not answer in 20 seconds\.$/u));
    expect(standsAt('mute').head).toBe(head);
  });
});

describe('somebody does not want it any more', () => {
  it('a hook is ended with everything it has started, and nobody is sent anything', async () => {
    copy('slow');
    commit('slow', 'three');
    mkdirSync(at('slow/.git/hooks'));
    writeFileSync(at('slow/.git/hooks/pre-push'), '#!/bin/sh\necho waits >&2\nsleep 50\n');
    const stop = new AbortController();
    const trip = pressed('slow', { stop: stop.signal, hears: (piece) => { if (piece.includes('waits')) stop.abort(); } });
    expect(await server.push(trip, 'origin')).toStrictEqual(failed(/^It was stopped\. The commits may have arrived all the same/u));
    expect(numberOf('slow-server', MAIN)).toBe(numberOf('slow', 'refs/remotes/origin/main'));
    // Whoever still ran would hold the folder.
    expect(() => { rmSync(at('slow'), { recursive: true, maxRetries: 5, retryDelay: 200 }); }).not.toThrow();
  });

  it('what is stopped before the files are changed changes none', async () => {
    copy('halted');
    others('halted', 'main', 'theirs');
    const [before, during, { head }] = [new AbortController(), new AbortController(), standsAt('halted')];
    before.abort();
    expect(await server.check(pressed('halted', { stop: before.signal }), ['origin'])).toStrictEqual(failed(/^origin: It was stopped\.$/u));
    // It is stopped when everything has come already.
    expect(await server.pull(pressed('halted', { stop: during.signal, hears: () => { during.abort(); } }), 'origin', PLAIN)).toStrictEqual(failed(/^It was stopped\.$/u));
    // And in the last look before the merge.
    const [late, text] = [new AbortController(), git.text.bind(git)];
    vi.spyOn(git, 'text').mockImplementation(async (folder, args, given) => { if (args[0] === 'for-each-ref') late.abort(); return await text(folder, args, given); });
    expect(await server.pull(pressed('halted', { stop: late.signal }), 'origin', PLAIN)).toStrictEqual(failed(/^It was stopped\.$/u));
    expect(standsAt('halted').head).toBe(head);
  });
});
