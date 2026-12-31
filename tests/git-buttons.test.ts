import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, handsOf, realAgents } from './real-agents.ts';
import { ON_A_MAC } from './this-system.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-git-buttons-')));
const at = (way: string): string => path.join(root, ...way.split('/'));
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'a@example.com' };
/** Nobody else waits for as long as that. */
const WAITS = `sleep 47.${process.pid}`;
let agents: Agents;
let window: OpenedWindow;

const git = (folder: string, ...args: readonly string[]): string => execFileSync('git', args, { cwd: at(folder), env: ENV, stdio: 'pipe', windowsHide: true }).toString().trim();
function commit(folder: string, title: string, files: Readonly<Record<string, string>> = {}): void {
  for (const [name, text] of Object.entries(files)) writeFileSync(at(`${folder}/${name}`), text);
  git(folder, 'add', '-A');
  git(folder, 'commit', '-q', '--allow-empty', '-m', title);
}
/** Somebody else sends something. */
function joe(title: string, files: Readonly<Record<string, string>>): void {
  git('joe', 'pull', '-q', '--ff-only');
  commit('joe', title, files);
  git('joe', 'push', '-q');
}
const onTheServer = (): string => git('server', 'log', '-1', '--format=%s', 'main');
const read = (way: string): string => readFileSync(at(way), 'utf8');
const locks = (): readonly string[] => readdirSync(at('work/.git'), { recursive: true }).map(String).filter((name) => name.endsWith('.lock'));
const waiting = (): number => (ON_A_MAC ? execFileSync('/bin/ps', ['-axo', 'command='], { encoding: 'utf8' }).split('\n').filter((row) => row.includes(`sleep 47.${process.pid}`)).length : Number(execFileSync('powershell.exe', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "Name='sleep.exe'" | Where-Object { $_.CommandLine -like '*47.${process.pid}*' }).Count`], { windowsHide: true }).toString()));

beforeAll(async () => {
  for (const folder of ['server', 'temp', 'hooks']) mkdirSync(at(folder));
  git('server', 'init', '-q', '--bare', '-b', 'main');
  git('.', 'clone', '-q', 'server', 'work');
  git('work', 'symbolic-ref', 'HEAD', 'refs/heads/main');
  commit('work', 'First', { 'a.txt': 'one\n', 'mine.txt': 'one\n', '.gitattributes': '*.slow filter=slow\n' });
  git('work', 'push', '-q', '-u', 'origin', 'main');
  git('.', 'clone', '-q', 'server', 'joe');
  commit('work', 'Second');
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: { ...agents.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', TEMP: at('temp'), TMP: at('temp') } });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  await window.newTerminal({ name: 'work', agent: CLAUDE.title });
  await window.page.keyboard.press('Alt+f');
  await window.page.getByRole('tab', { name: 'Git' }).click();
});
afterAll(async () => {
  // The last test has closed the window, unless it has failed.
  await window.close().catch(() => undefined);
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

/** The person has been somewhere else, and their mouse is not over the list. */
const comeBack = async (): Promise<void> => {
  await window.page.mouse.move(500, 500);
  await window.page.evaluate("window.dispatchEvent(new Event('focus'))");
};
const press = async (name: RegExp | string): Promise<void> => { await window.page.locator('g-repository-bar').getByRole('button', { name }).click(); };
const says = async (): Promise<string> => await window.page.locator('g-repository-bar .errand p').innerText({ timeout: 100 }).catch(() => '');
const tab = async (): Promise<string> => (await window.page.locator('g-git').innerText()).replaceAll(/\s+/gu, ' ');

describe('Push and Pull', () => {
  it('Push sends what the person has seen, and not what an agent has added since then', async () => {
    await expect.poll(async () => await window.kind('work'), SOON).toBe('idle');
    await window.page.getByRole('button', { name: 'Push 1 to origin/main' }).waitFor();
    // The mouse is over the list, so it stays as it is.
    await window.page.locator('g-git .commit', { hasText: 'Second' }).hover();
    commit('work', 'Third');
    await press('Push 1 to origin/main');
    await expect.poll(says, SOON).toMatch(/^Everything up to [\da-f]{7} is on origin\/main now\.$/u);
    expect(onTheServer()).toBe('Second');
    // What has come of it is seen wherever the mouse is.
    await expect.poll(tab, SOON).toMatch(/Push 1 to origin\/main .*Not sent to origin\/main 1 .*Third .*On the server origin\/main, as it said .* Second /u);
    expect(read('data/log.txt')).toContain('push in work, main: done');
  });

  it('Check now asks the server, and Pull brings what is there. What is not committed stays', async () => {
    joe('Theirs', { 'a.txt': 'two\n' });
    git('work', 'reset', '-q', '--hard', 'origin/main');
    writeFileSync(at('work/mine.txt'), 'not committed\n');
    await press('Check now');
    await expect.poll(says, SOON).toBe('1 commit on origin/main is not here yet.');
    await expect.poll(tab, SOON).toMatch(/Pull 1 .*Theirs Ann .* ↓/u);
    expect(read('work/a.txt')).toBe('one\n');
    await press('Pull 1');
    await expect.poll(says, SOON).toBe('1 commit has come from origin/main.');
    expect([read('work/a.txt'), read('work/mine.txt')]).toStrictEqual(['two\n', 'not committed\n']);
    await expect.poll(tab, SOON).toMatch(/Everything is sent to origin\/main\. .*Theirs/u);
  });

  it('while the agent works Pull asks once more', async () => {
    joe('More', { 'a.txt': 'three\n' });
    await window.page.keyboard.press('Alt+1');
    await handsOf(window, CLAUDE, 'work').write('order:think for:work message:1');
    await expect.poll(async () => await window.kind('work'), SOON).toBe('working');
    await press('Pull');
    await expect.poll(says, SOON).toMatch(/^1 commit can come from origin\/main, but an agent works in this folder now/u);
    expect(read('work/a.txt')).toBe('two\n');
    await press('Pull all the same');
    await expect.poll(says, SOON).toBe('1 commit has come from origin/main.');
    expect(read('work/a.txt')).toBe('three\n');
    await window.page.keyboard.press('Alt+1');
    await window.page.keyboard.press('Escape');
    await expect.poll(async () => await window.kind('work'), SOON).toBe('idle');
  });
});

describe('what takes long', () => {
  it('is there again when the page is loaded anew, and Cancel ends it with everything it has started', async () => {
    commit('work', 'Fourth', { 'mine.txt': 'mine\n' });
    writeFileSync(at('hooks/pre-push'), `#!/bin/sh\necho "looks at it" >&2\n${WAITS} &\n${WAITS}\n`, { mode: 0o755 });
    git('work', 'config', 'core.hooksPath', at('hooks'));
    await comeBack();
    await press('Push 1 to origin/main');
    await expect.poll(says, SOON).toMatch(/^Push: looks at it/u);
    await window.page.reload();
    await window.page.getByRole('tab', { name: 'Git' }).click();
    await expect.poll(async () => await window.page.locator('header .busy').innerText(), SOON).toMatch(/^Push/u);
    await expect.poll(says, SOON).toContain('Nothing was heard for a while.');
    expect(waiting()).toBeGreaterThan(0);
    await press('Cancel');
    await expect.poll(says, SOON).toMatch(/^It was stopped\. The commits may have arrived all the same/u);
    expect([waiting(), locks(), onTheServer()]).toStrictEqual([0, [], 'More']);
  });

  it('when the files are being changed that goes to its end, also after the window is closed, and nobody is left', async () => {
    rmSync(at('hooks/pre-push'));
    writeFileSync(at('hooks/post-merge'), `#!/bin/sh\n${WAITS} &\n${WAITS}\n`, { mode: 0o755 });
    git('work', 'push', '-q');
    joe('Slow', { 'large.slow': 'large\n' });
    git('work', 'config', 'filter.slow.smudge', 'sleep 6; cat');
    await comeBack();
    await press('Pull');
    await expect.poll(() => existsSync(at('work/.git/index.lock')), SOON).toBe(true);
    await press('Cancel');
    await expect.poll(async () => await window.page.locator('g-repository-bar > [role=alert]').innerText(), SOON).toBe('The files are being changed now, and that goes to its end.');
    expect(await window.close()).toStrictEqual({ asked: true, code: 0 });
    expect([read('work/large.slow'), locks(), git('work', 'log', '-1', '--format=%s'), git('work', 'status', '--porcelain')]).toStrictEqual(['large\n', [], 'Slow', '']);
    expect([read('data/log.txt'), waiting()]).toStrictEqual([expect.stringContaining('pull in work, main: done'), 0]);
  });
});
