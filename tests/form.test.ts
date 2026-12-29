import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CODEX, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-form-')));
const at = (name: string): string => path.join(root, name);
let agents: Agents;
let window: OpenedWindow;
beforeAll(async () => {
  mkdirSync(at('work'));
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
});
