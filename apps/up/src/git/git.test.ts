import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Git, gitEnvironment } from './git';
import { PATIENT, clear } from '../testing/patience';
import { here } from '../system/here';

vi.setConfig(PATIENT);

const ENV = process.env as Record<string, string>;
let folder = '';
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-git-')); });
afterEach(async () => { await clear(folder); });
const gitAt = (file: string | null, longestMs?: number): Git => new Git({ find: async () => await Promise.resolve(file), env: ENV }, longestMs);

it('git gets the environment of the person without what an editor or another git has left in it', () => {
  expect(gitEnvironment({ PATH: 'x', GIT_ASKPASS: 'askpass.sh', SSH_ASKPASS: 'a', VSCODE_GIT_IPC_HANDLE: 'pipe', GIT_DIR: '.git', GIT_INDEX_FILE: 'i', GIT_SSH_COMMAND: 'my ssh' }))
    .toStrictEqual({ PATH: 'x', GIT_SSH_COMMAND: 'my ssh', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'none', LC_ALL: 'C.UTF-8' });
});

it('what git prints comes back, and when it refuses its own words', async () => {
  const git = gitAt('git');
  expect(await git.text(folder, ['--version'])).toMatch(/^git version/u);
  expect(await git.text(folder, ['hash-object', '--stdin'], { text: 'a\n' })).toMatch(/^[0-9a-f]{40}\n$/u);
  expect(await git.text(folder, ['status'])).toStrictEqual({ refused: expect.stringContaining('not a git repository') as string });
  // It does not read what it is given, and that is no failure.
  expect(await git.text(folder, ['--version'], { text: 'x'.repeat(5_000_000) })).toMatch(/^git version/u);
});

it('a setting for one call counts whatever is in its name, and beside those that are in the environment already', async () => {
  const git = new Git({ find: async () => await Promise.resolve('git'), env: { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'shop.before', GIT_CONFIG_VALUE_0: 'there' } });
  const settings = [['filter.a=b.clean', 'one'], ['shop.name', 'two']] as const;
  const read = async (name: string): Promise<unknown> => await git.text(folder, ['config', '--get-all', name], { settings });
  expect([await read('filter.a=b.clean'), await read('shop.before')]).toStrictEqual(['one\n', 'there\n']);
  expect(String(await read('shop.name')).trim().split('\n').at(-1)).toBe('two');
});

it('a computer without git says so, and so does one that cannot start it', async () => {
  expect(await gitAt(null).text(folder, ['status'])).toStrictEqual({ refused: here.says.noGit });
  expect(await gitAt(path.join(folder, 'no-git.exe')).text(folder, [])).toStrictEqual({ refused: expect.stringContaining('ENOENT') as string });
});

it('the same is said when something is to be done, and what was stopped before it has begun does not begin', async () => {
  expect(await gitAt(null).go(folder, ['init'], { env: ENV })).toStrictEqual({ refused: here.says.noGit });
  expect(await gitAt('git').go(folder, ['init'], { env: ENV, stop: AbortSignal.abort() })).toStrictEqual({ refused: 'It was stopped.' });
  expect(readdirSync(folder)).toStrictEqual([]);
  expect(await gitAt('git').go(folder, ['init', '-q'], { env: ENV })).toBe('');
});

it('one that hangs is ended after its time, together with what it has started, and the next one gets its turn', async () => {
  // As a git whose helper waits for somebody.
  const hangs = ['-c', 'alias.hangs=!sleep 100', 'hangs'];
  const git = gitAt('git', 700);
  const since = Date.now();
  const answers = await Promise.all(Array.from({ length: 5 }, async () => await git.text(folder, hangs)));
  expect(new Set(answers.map((answer) => (typeof answer === 'string' ? answer : answer.refused)))).toStrictEqual(new Set(['git did not answer in 0.7 seconds.']));
  expect(Date.now() - since).toBeLessThan(90_000);
  // A program that was still there would hold its folder.
  expect(() => { rmSync(folder, { recursive: true }); }).not.toThrow();
});

it('whoever a hook of the person leaves behind does not hold it', async () => {
  const since = Date.now();
  // It has gone out of the folder, or nobody could take that away.
  expect(await gitAt('git').go(folder, ['-c', 'alias.leaves=!(cd / && sleep 60) & echo left', 'leaves'], { env: ENV })).toBe('left\n');
  expect(Date.now() - since).toBeLessThan(55_000);
});

it('one that says too much is not listened to for ever', async () => {
  expect(await gitAt('git').text(folder, ['-c', 'alias.talks=!head -c 70000000 /dev/zero', 'talks'])).toStrictEqual({ refused: 'git has more to say about this folder than can be shown.' });
});
