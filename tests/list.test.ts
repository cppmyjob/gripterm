import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Agents, CODEX, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

const SOON = { timeout: 20_000 };

const root = mkdtempSync(path.join(tmpdir(), 'gripterm-list-'));
const folder = path.join(root, 'work');
let agents: Agents;
let window: OpenedWindow;

beforeAll(async () => {
  mkdirSync(folder);
  agents = await realAgents(root, [folder]);
  window = await OpenedWindow.open({ data: path.join(root, 'data'), folder, env: agents.env });
  for (const name of ['one', 'two']) {
    await window.newTerminal({ name, agent: CODEX.title });
    await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON);
  }
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

describe('the list in the real window, with a real agent', () => {
  it('a name is changed in its place, and typing goes on in the terminal', async () => {
    await window.page.keyboard.press('Alt+e');
    await window.page.keyboard.type('sales report');
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['one', 'sales report']);
    await window.page.keyboard.type('hello', { delay: 45 });
    await expect.poll(async () => await window.screen(), SOON).toContain('hello');
  });

  it('one whose agent is there is closed after a question, and "Keep it" keeps it', async () => {
    const question = window.page.getByRole('alertdialog');
    await window.page.keyboard.press('Alt+x');
    await question.getByRole('button', { name: 'Keep it' }).click();
    expect(await window.names()).toStrictEqual(['one', 'sales report']);
    await window.page.keyboard.press('Alt+x');
    await expect.poll(async () => await question.innerText(), SOON).toContain('Close “sales report”?');
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['one']);
  });

  it('one that has ended says so and is closed without a question', async () => {
    await window.page.keyboard.type('/quit', { delay: 45 });
    await new Promise((resolve) => { setTimeout(resolve, 400); });
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.kind('one'), SOON).toBe('stopped');
    await window.page.keyboard.press('Alt+x');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual([]);
    expect(await window.close()).toStrictEqual({ asked: false, code: 0 });
  });
});
