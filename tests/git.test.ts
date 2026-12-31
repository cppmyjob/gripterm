import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-git-tab-')));
const at = (way: string): string => path.join(root, ...way.split('/'));
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'a@example.com' };
let agents: Agents;
let window: OpenedWindow;

const git = (folder: string, ...args: readonly string[]): string => execFileSync('git', args, { cwd: at(folder), env: ENV, stdio: 'pipe', windowsHide: true }).toString();
function commit(folder: string, title: string, files: Readonly<Record<string, string>>): void {
  for (const [name, text] of Object.entries(files)) writeFileSync(at(`${folder}/${name}`), text);
  git(folder, 'add', '-A');
  git(folder, 'commit', '-qm', title);
}
/** What this copy knows of, and does not have. */
const missingIn = (folder: string): number => git(folder, 'rev-list', '--objects', '--missing=print', '--all').split('\n').filter((line) => line.startsWith('?')).length;

beforeAll(async () => {
  for (const folder of ['server', 'trace', 'temp']) mkdirSync(at(folder));
  git('server', 'init', '-q', '--bare', '-b', 'main');
  for (const [name, value] of [['uploadpack.allowFilter', 'true'], ['uploadpack.allowAnySHA1InWant', 'true']] as const) git('server', 'config', name, value);
  const server = `file://${at('server').replaceAll('\\', '/')}`;
  git('.', 'clone', '-q', server, 'work');
  git('work', 'symbolic-ref', 'HEAD', 'refs/heads/main');
  commit('work', 'First', { 'a.ts': 'one\ntwo\nthree\n', 'gone.txt': 'the old text\n' });
  commit('work', 'Second', { 'a.ts': 'one\n2\nthree\n' });
  git('work', 'push', '-q', '-u', 'origin', 'main');
  // Its texts are fetched when somebody needs them, and nobody here is to do that by looking.
  git('.', 'clone', '-q', '--filter=blob:none', server, 'partial');
  commit('work', 'Change the limit', { 'a.ts': 'one\n2\n3\n' });
  rmSync(at('work/gone.txt'));
  agents = await realAgents(root, [at('work'), at('partial')]);
  // What lies in the folder for things nobody needs tomorrow is no work, and this test lies there: so it moves that folder. Every git writes down what it was asked.
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: { ...agents.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', TEMP: at('temp'), TMP: at('temp'), GIT_TRACE2_EVENT: at('trace') } });
  await window.page.setViewportSize({ width: 1536, height: 900 });
});
afterAll(async () => {
  await window.close();
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

/** Every git that was started in this window, and by another one, with its words. */
const started = (): readonly string[] => readdirSync(at('trace')).flatMap((name) => readFileSync(at(`trace/${name}`), 'utf8').split('\n')).filter((line) => line.includes('"event":"start"'));
const tab = async (): Promise<string> => (await window.page.locator('g-git').innerText()).replaceAll(/\s+/gu, ' ');

describe('the Git tab', () => {
  it('shows what is not committed, what is not sent and what the server has, also of a copy that is not whole', async () => {
    const { page } = window;
    for (const folder of ['work', 'partial']) {
      await window.newTerminal({ name: folder, agent: CLAUDE.title, folder: at(folder) });
      await expect.poll(async () => await window.kind(folder), SOON).toBe('idle');
    }
    const missing = missingIn('partial');
    expect(missing).toBeGreaterThan(0);
    await page.keyboard.press('Alt+f');
    await page.getByRole('tab', { name: 'Git' }).click();
    await expect.poll(tab, SOON).toMatch(/partial main .*Everything is committed\. Everything is sent to origin\/main\. On the server .*Second .*First/u);
    await page.locator('g-git .commit', { hasText: 'Second' }).click();
    await expect.poll(tab, SOON).toMatch(/Second .*a\.ts M/u);
    await page.locator('g-commit g-file-row button').click();
    await expect.poll(async () => await page.locator('g-file-view').innerText(), SOON).toContain('from promisor remote');
    expect(missingIn('partial')).toBe(missing);
    await page.keyboard.press('Alt+1');
    await expect.poll(tab, SOON).toMatch(/work main .*Push 1 to origin\/main .*Not committed 1 .*gone\.txt D Not sent to origin\/main 1 .*Change the limit Ann .* ↑ On the server origin\/main, as it said .* ago .*Second .*First/u);
  });

  it('a commit shows its files, a file what was changed in it, and one that was deleted the text it had', async () => {
    const { page } = window;
    await page.locator('g-git .commit', { hasText: 'Change the limit' }).click();
    await page.locator('g-commit g-file-row button', { hasText: 'a.ts' }).click();
    await page.locator('.cm-deletedChunk', { hasText: 'three' }).waitFor();
    await page.locator('.cm-content').click();
    await page.keyboard.type('nobody can write here');
    expect(await page.locator('.cm-content').innerText()).not.toContain('nobody can write here');
    await page.locator('g-git g-file-row button', { hasText: 'gone.txt' }).click();
    await page.locator('.cm-content', { hasText: 'the old text' }).waitFor();
    await page.keyboard.press('Escape');
  });

  it('nobody has gone to the server for that, and what is new there is not seen until somebody asks', async () => {
    git('.', 'clone', '-q', '-b', 'main', 'server', 'others');
    commit('others', 'Of somebody else', { 'b.ts': 'four\n' });
    git('others', 'push', '-q', 'origin', 'main');
    await handsOf(window, CLAUDE, 'work').write('order:answer for:work message:1');
    await expect.poll(async () => await window.kind('work'), SOON).toBe('working');
    // Git is asked once more when the turn is over.
    git('work', 'commit', '-q', '--allow-empty', '-m', 'One more');
    await expect.poll(async () => await window.kind('work'), SOON).toBe('idle');
    // The mouse is still over the list, so nothing moves there until somebody wants to see it.
    await expect.poll(tab, SOON).toMatch(/^1 new work main .*Change the limit/u);
    await window.page.locator('g-git .fresh').click();
    await expect.poll(tab, SOON).toMatch(/Not sent to origin\/main 2 .*One more .*Change the limit/u);
    expect(await tab()).not.toContain('Of somebody else');
    // Git begins by itself to fetch what a copy does not have, and is not let out. So it is the server that has to tell whether anybody came.
    expect(started().filter((line) => line.includes('upload-pack') || line.includes('receive-pack'))).toStrictEqual([]);
    execFileSync('git', ['fetch', '-q'], { cwd: at('work'), env: { ...ENV, GIT_TRACE2_EVENT: at('trace') }, windowsHide: true });
    expect(started().filter((line) => line.includes('upload-pack'))).not.toStrictEqual([]);
  });
});
