import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-form-')));
const at = (name: string): string => path.join(root, name);
let agents: Agents;
let window: OpenedWindow;
/** The person has worked in ten folders, and has talked with Claude Code in one of them for a long time. */
function remember(): void {
  const visited = Array.from({ length: 10 }, (_, number) => ({ folder: at(`work${number || ''}`), at: number }));
  mkdirSync(at('data'));
  writeFileSync(at('data/desk.json'), JSON.stringify({ version: 1, nextNumber: 1, terminals: [], visited }));
  const project = at(`claude/projects/${at('work').replaceAll(/[^a-z\d]/giu, '-')}`);
  mkdirSync(project, { recursive: true });
  for (let number = 10; number < 40; number += 1) writeFileSync(path.join(project, `aaaaaaaa-1111-4111-8111-1111111111${number}.jsonl`), `${JSON.stringify({ type: 'user', parentUuid: null, cwd: at('work'), message: { role: 'user', content: `look at the number ${number}` } })}\n`);
}
beforeAll(async () => {
  mkdirSync(at('work'));
  remember();
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

it('beside the files the form for a new terminal has everything in sight, and it offers the agent of the terminal in front', async () => {
  const { page } = window;
  await page.setViewportSize({ width: 1366, height: 700 });
  await window.newTerminal({ name: 'one', agent: CODEX.title });
  await expect.poll(async () => await window.kind('one'), SOON).toBe('idle');
  await page.keyboard.press('Alt+f');
  await page.locator('g-files').waitFor(SOON);
  await page.keyboard.press('Alt+n');
  const form = page.locator('g-new-terminal');
  await form.waitFor(SOON);
  expect(await form.getByLabel(CODEX.title).isChecked()).toBe(true);
  const edges = async (selector: string): Promise<{ readonly right: number; readonly bottom: number }> => await page.evaluate(`(() => { const { right, bottom } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { right, bottom }; })()`);
  const [room, browse, start] = [await edges('main'), await edges('g-new-terminal .folder button'), await edges('g-new-terminal footer .main')];
  expect([browse.right < room.right, start.right < room.right, start.bottom < room.bottom]).toStrictEqual([true, true, true]);
  await form.getByLabel(CLAUDE.title, { exact: true }).check();
  await expect.poll(async () => await form.locator('g-conversations li').count(), SOON).toBe(31);
  // The lists have given way, and the button has not. Of each at least three rows are wholly in sight.
  const inSight = async (list: string): Promise<number> => await page.evaluate(`(() => { const { top, bottom } = document.querySelector('${list} ul').getBoundingClientRect(); return [...document.querySelectorAll('${list} li')].filter((row) => { const at = row.getBoundingClientRect(); return at.top >= top - 1 && at.bottom <= bottom + 1; }).length; })()`);
  expect([await inSight('g-visited-folders') >= 3, await inSight('g-conversations') >= 3, (await edges('g-new-terminal footer .main')).bottom < room.bottom]).toStrictEqual([true, true, true]);
  // Whoever writes a long text there sees six rows of it, and the button.
  await form.locator('[name=words]').fill(Array.from({ length: 9 }, (_, row) => `row ${row}`).join('\n'));
  const field = await page.evaluate<number>("document.querySelector('[name=words]').clientHeight");
  expect([field >= 120, (await edges('g-new-terminal footer .main')).bottom < room.bottom]).toStrictEqual([true, true]);
});
