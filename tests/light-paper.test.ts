import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, answerFor, handsOf, realAgents } from './real-agents.ts';
import { ON_A_MAC } from './this-system.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-light-')));
const folder = path.join(root, 'work');
let agents: Agents;
let window: OpenedWindow;

beforeAll(async () => {
  mkdirSync(folder);
  agents = await realAgents(root, [folder], { theme: 'dark-daltonized' });
  window = await OpenedWindow.open({ data: path.join(root, 'data'), folder, env: agents.env });
  await window.page.keyboard.press('Control+,');
  await window.page.locator('g-settings button', { hasText: 'Day' }).first().click();
  await window.page.keyboard.press('Escape');
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

/** How light the strip is on which these words stand, from 0 to 255; null when they have none of their own. */
const stripBelow = async (words: string): Promise<number | null> => await window.page.evaluate(`(() => {
  const row = [...document.querySelectorAll('.xterm-rows > div')].find((one) => one.textContent.includes(${JSON.stringify(words)}));
  const grounds = [...row?.querySelectorAll('span') ?? []].map((span) => getComputedStyle(span).backgroundColor).filter((ground) => ground !== 'rgba(0, 0, 0, 0)' && ground !== 'transparent');
  const parts = grounds.map((ground) => (ground.match(/[\\d.]+/g) ?? []).slice(0, 3).map(Number));
  return parts.length === 0 ? null : Math.min(...parts.map(([red, green, blue]) => red * 0.3 + green * 0.59 + blue * 0.11));
})()`);

// On Windows the console hands the question of Codex for the colour of its paper on to nobody, and it draws for dark paper.
it.each([{ agent: CLAUDE, name: 'one' }, ...(ON_A_MAC ? [{ agent: CODEX, name: 'two' }] : [])])('$agent.title draws for light paper when the window has that, and answers of the terminal do not come into its line', async ({ agent, name }) => {
  const settings = path.join(agents.env.CLAUDE_CONFIG_DIR ?? '', 'settings.json');
  const before = readFileSync(settings, 'utf8');
  await window.newTerminal({ name, agent: agent.title });
  await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON);
  expect(await window.screen()).not.toContain('rgb:');
  await handsOf(window, agent, name).say('answer');
  await expect.poll(async () => await window.screen(), SOON).toContain(answerFor(name));
  await expect.poll(async () => await stripBelow('message:1') ?? 0, SOON).toBeGreaterThan(200);
  expect(readFileSync(settings, 'utf8')).toBe(before);
});
