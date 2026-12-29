import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NOBODY, at, begin, changed, closeShops, commit, copy, give, numberOf, openShops, run, save, set, standsAt } from '../testing/shops';
import { git, pressed } from '../testing/trips';
import { type End, ToServer, type Trip } from './to-server';

const MAIN = 'refs/heads/main';
const server = new ToServer({ git, env: NOBODY, login: async () => await Promise.resolve(null) });

beforeAll(openShops);
afterAll(closeShops);
afterEach(() => { vi.restoreAllMocks(); });

const PLAIN = { isSure: false, works: () => false, merges: () => undefined };
const failed = (words: RegExp): End => ({ state: 'failed', words: expect.stringMatching(words) as string });
const read = (way: string): string => readFileSync(at(way), 'utf8');
const pull = async (folder: string, over: Partial<Trip> = {}): Promise<End> => await server.pull(pressed(folder, over), 'origin', PLAIN);
/** Git does not see these. */
const ignore = (folder: string, ...ways: readonly string[]): void => {
  mkdirSync(at(`${folder}/.git/info`), { recursive: true });
  writeFileSync(at(`${folder}/.git/info/exclude`), ways.map((way) => `${way}\n`).join(''));
};
const HERE_ALREADY = String.raw`^This is here already, and Pull would write over it\. Move it away first:\n`;

describe('what a merge leaves alone', () => {
  it('a file that git ignores, and one with a long path comes', async () => {
    changed('ignored', { '.env': 'theirs\n' });
    ignore('ignored', '.env');
    writeFileSync(at('ignored/.env'), 'mine\n');
    expect(await pull('ignored')).toStrictEqual(failed(/\.env[\s\S]*Aborting/u));
    expect(read('ignored/.env')).toBe('mine\n');
    rmSync(at('ignored/.env'));
    // Longer than old programs of Windows can take. Only git itself has to put it there.
    const [long, before] = [`${'deep/'.repeat(60)}a.txt`, numberOf('ignored', MAIN)];
    run('ignored', 'reset', '-q', '--soft', 'refs/remotes/origin/main');
    run('ignored', 'update-index', '--add', '--cacheinfo', `100644,${run('ignored', 'rev-parse', 'HEAD:a.txt')},${long}`);
    run('ignored', 'commit', '-q', '-m', 'long');
    give('ignored');
    run('ignored', 'update-ref', MAIN, before);
    run('ignored', 'read-tree', before);
    expect(await pull('ignored')).toMatchObject({ state: 'done' });
    expect(read(`ignored/${long}`)).toBe('one\n');
  });

  it('a change of the person that stands in the way, and git says which it is', async () => {
    changed('way', { 'b.txt': 'two\n' });
    writeFileSync(at('way/b.txt'), 'mine\n');
    expect(await pull('way')).toStrictEqual(failed(/b\.txt[\s\S]*Aborting/u));
    expect(read('way/b.txt')).toBe('mine\n');
  });

  it('before the first commit too, where git listens to nobody: no file is written over, and no folder goes', async () => {
    copy('known');
    save('known', 'files', { '.env': 'theirs\n', data: 'theirs\n', ...Object.fromEntries(Array.from({ length: 10 }, (_, place) => [`f${place}.txt`, 'theirs\n'])) });
    give('known');
    begin('own');
    set('own', 'remote "origin"', `url = ${at('known-server').replaceAll('\\', '/')}`, 'fetch = +refs/heads/*:refs/remotes/origin/*');
    ignore('own', '*');
    mkdirSync(at('own/data'));
    for (const way of ['.env', 'data/mine.csv']) writeFileSync(at(`own/${way}`), 'mine\n');
    expect(await pull('own')).toStrictEqual(failed(new RegExp(String.raw`${HERE_ALREADY}\.env\ndata$`, 'u')));
    for (let place = 0; place < 10; place += 1) writeFileSync(at(`own/f${place}.txt`), 'mine\n');
    expect(await pull('own')).toStrictEqual(failed(new RegExp(String.raw`${HERE_ALREADY}\.env\ndata\n(?:f\d\.txt\n){8}and 2 more$`, 'u')));
    expect([read('own/.env'), read('own/data/mine.csv'), standsAt('own').head]).toStrictEqual(['mine\n', 'mine\n', null]);
  });

  it('and where only a part of the files is here: git would only warn', async () => {
    changed('part', { '.env': 'theirs\n', 'notes.md': 'theirs\n', data: 'theirs\n' });
    run('part', 'sparse-checkout', 'init', '--cone');
    ignore('part', '.env');
    mkdirSync(at('part/data'));
    for (const way of ['.env', 'notes.md', 'data/mine.csv']) writeFileSync(at(`part/${way}`), 'mine\n');
    expect(await pull('part')).toStrictEqual(failed(new RegExp(String.raw`${HERE_ALREADY}\.env\ndata\nnotes\.md$`, 'u')));
    expect(['.env', 'notes.md', 'data/mine.csv'].map((way) => read(`part/${way}`))).toStrictEqual(['mine\n', 'mine\n', 'mine\n']);
    for (const way of ['.env', 'notes.md', 'data']) rmSync(at(`part/${way}`), { recursive: true });
    expect(await pull('part')).toMatchObject({ state: 'done' });
  });

  it('a repository inside of this one with all that is in it, where a file comes in its place', async () => {
    copy('outer');
    mkdirSync(at('outer/tool'));
    begin('outer/tool');
    commit('outer/tool', 'of its own');
    save('outer', 'files', { 'a.txt': 'one\n' });
    const before = numberOf('outer', MAIN);
    run('outer', 'update-index', '--force-remove', 'tool');
    run('outer', 'update-index', '--add', '--cacheinfo', `100644,${run('outer', 'rev-parse', 'HEAD:a.txt')},tool`);
    run('outer', 'commit', '-q', '-m', 'a file now');
    give('outer');
    run('outer', 'update-ref', MAIN, before);
    run('outer', 'read-tree', before);
    writeFileSync(at('outer/tool/mine.txt'), 'mine\n');
    expect(await pull('outer')).toStrictEqual(failed(new RegExp(String.raw`${HERE_ALREADY}tool$`, 'u')));
    expect([read('outer/tool/mine.txt'), standsAt('outer/tool').head !== null]).toStrictEqual(['mine\n', true]);
  });

  it('when git does not say what comes nothing is merged', async () => {
    changed('mute', { 'a.txt': 'two\n' });
    const text = git.text.bind(git);
    vi.spyOn(git, 'text').mockImplementation(async (folder, args, given) => await (args[0] === 'diff-tree' ? Promise.resolve({ refused: 'git did not answer in 20 seconds.' }) : text(folder, args, given)));
    expect(await pull('mute')).toStrictEqual(failed(/^git did not answer in 20 seconds\.$/u));
    expect(read('mute/a.txt')).toBe('one\n');
  });
});

describe('a merge that cannot be done as a whole', () => {
  /** Another program has this file open, as those of an office do: it can be read, and nobody can take it away. */
  async function holds(file: string): Promise<ChildProcess> {
    const program = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$file = [IO.File]::Open('${file}', 'Open', 'Read', 'Read'); 'open'; Start-Sleep 60`], { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
    await once(program.stdout, 'data');
    return program;
  }

  it.runIf(process.platform === 'win32')('does not begin while another program has one of the files open', async () => {
    changed('open', { 'a.txt': 'two\n', 'b.txt': 'two\n', 'c.txt': 'new\n' });
    const program = await holds(at('open/b.txt'));
    expect(await pull('open')).toStrictEqual(failed(/^Another program has these files open, and Pull would stop in the middle of it\. Close them first:\nb\.txt$/u));
    expect([read('open/a.txt'), existsSync(at('open/c.txt'))]).toStrictEqual(['one\n', false]);
    program.kill();
    await once(program, 'exit');
    expect(await pull('open')).toMatchObject({ state: 'done' });
    expect([read('open/a.txt'), read('open/b.txt'), read('open/c.txt')]).toStrictEqual(['two\n', 'two\n', 'new\n']);
  });

  const STOPPED = 'It has stopped in the middle. The branch is where it was, and these are as on the server already, so git shows them as changed:\n';

  it('and fails all the same says which files are as on the server already, and which are not there', async () => {
    changed('strict', { '.gitattributes': 'b.txt filter=strict\n', 'a.txt': 'two\n', 'b.txt': 'two\n' });
    set('strict', 'filter "strict"', 'smudge = "echo There is no key. >&2; exit 1"', 'required = true');
    const [{ head }, { state, words }] = [standsAt('strict'), await pull('strict')];
    expect([state, words.includes('There is no key.'), words.slice(words.indexOf(STOPPED))]).toStrictEqual(['failed', true, `${STOPPED}a.txt\n.gitattributes\nThese were taken away, and the new ones have not come:\nb.txt`]);
    expect(standsAt('strict').head).toBe(head);
  });

  it('and does not begin says nothing of files somebody else is writing', async () => {
    changed('log', { 'b.txt': 'two\n' });
    writeFileSync(at('log/b.txt'), 'mine\n');
    const hears = (piece: string): void => { if (piece.includes('Aborting')) writeFileSync(at('log/b.txt'), 'mine, and more\n'); };
    const { state, words } = await pull('log', { hears });
    expect([state, words.includes('Aborting'), words.includes('in the middle'), read('log/b.txt')]).toStrictEqual(['failed', true, false, 'mine, and more\n']);
  });

  it('and git does not compare the files afterwards says what may be', async () => {
    changed('dumb', { '.gitattributes': '*.strict filter=strict\n', 'a.txt': 'two\n', 'c.strict': 'two\n' });
    set('dumb', 'filter "strict"', 'smudge = "exit 1"', 'required = true');
    const text = git.text.bind(git);
    vi.spyOn(git, 'text').mockImplementation(async (folder, args, given) => await (args[0] === 'hash-object' ? Promise.resolve({ refused: 'git did not answer in 20 seconds.' }) : text(folder, args, given)));
    const { words } = await pull('dumb');
    expect(words.slice(words.indexOf('It has'))).toBe(`${STOPPED.replace('these are', 'these may be')}a.txt\n.gitattributes`);
  });

  it('says the same when somebody has stopped it there, and leaves nothing locked', async () => {
    changed('halfway', { '.gitattributes': '*.slow filter=slow\n', 'c.slow': 'two\n' });
    set('halfway', 'filter "slow"', 'smudge = "echo changes >&2; sleep 50"');
    const [stop, { head }] = [new AbortController(), standsAt('halfway')];
    expect(await pull('halfway', { stop: stop.signal, hears: (piece) => { if (piece.includes('changes')) stop.abort(); } })).toStrictEqual(failed(/^It was stopped\.\nIt has stopped in the middle\. .*:\n\.gitattributes$/u));
    expect([standsAt('halfway').head, existsSync(at('halfway/.git/index.lock'))]).toStrictEqual([head, false]);
  });
});

describe('a hook that runs when the files are done', () => {
  it('can be stopped, and everything is here. Until then it is known that they are not', async () => {
    changed('bound', { '.gitattributes': '*.slow filter=slow\n', 'c.slow': 'two\n' });
    set('bound', 'filter "slow"', 'smudge = "echo changes >&2; until [ -e .git/go-on ]; do sleep 0.1; done; cat"');
    mkdirSync(at('bound/.git/hooks'));
    // An agent begins to commit in that moment. Its lock is not ours.
    writeFileSync(at('bound/.git/hooks/post-merge'), '#!/bin/sh\necho of an agent > .git/index.lock\necho waits >&2\nsleep 50\n');
    const [stop, merged]: [AbortController, boolean[]] = [new AbortController(), []];
    let ask = async (): Promise<void> => { await Promise.reject(new Error('Nothing is merged yet.')); };
    const hears = (piece: string): void => {
      if (piece.includes('changes')) void ask().then(() => { writeFileSync(at('bound/.git/go-on'), ''); });
      if (piece.includes('waits')) void ask().then(() => { stop.abort(); });
    };
    const how = { ...PLAIN, merges: (isMerged: () => Promise<boolean>): void => { ask = async (): Promise<void> => { merged.push(await isMerged()); }; } };
    expect(await server.pull(pressed('bound', { stop: stop.signal, hears }), 'origin', how)).toStrictEqual({ state: 'done', words: '1 commit has come from origin/main. It was stopped after that: a hook may have left something half done.' });
    expect([merged, read('bound/c.slow'), standsAt('bound').head, read('bound/.git/index.lock')]).toStrictEqual([[false, true], 'two\n', numberOf('bound-server', MAIN), 'of an agent\n']);
  });
});
