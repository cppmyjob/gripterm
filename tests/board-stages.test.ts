import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, handsOf, realAgents } from './real-agents.ts';
import { leaveOnDisk, watchSizes } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** The line with the stages above two real agents. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-stages-')));
const at = (way: string): string => path.join(root, way);
const SHOP = at('data/workflows/shop.json');
let agents: Agents;
let window: OpenedWindow;
let sizes: () => Promise<number>;
let workflow = '';

beforeAll(async () => {
  mkdirSync(at('work'));
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [{ name: 'two', is: 'running' }]);
  workflow = readFileSync(SHOP, 'utf8');
  rmSync(at('data/workflows'), { recursive: true });
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  await vi.waitUntil(async () => await window.kind('two') === 'idle', SOON);
  await window.newTerminal({ name: 'one', agent: 'Claude Code' });
  await vi.waitUntil(async () => await window.kind('one') === 'idle', SOON);
  sizes = await watchSizes(window);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const strip = async (): Promise<string> => (await window.page.locator('g-stages nav').allInnerTexts()).join('').replaceAll(/\s+/gu, ' ').trim();
const isAt = async (): Promise<readonly string[]> => await window.page.locator('g-stages [aria-current=step]').allInnerTexts();
const press = async (words: string): Promise<void> => { await window.page.locator('g-stages nav button').getByText(words, { exact: true }).click(); };
const note = async (): Promise<readonly string[]> => await window.page.locator('g-note span').allInnerTexts();
const lowest = async (part: string): Promise<number> => { const { y = 0, height = 0 } = await window.page.locator(part).boundingBox() ?? {}; return y + height; };
const high = async (): Promise<number> => (await window.page.locator('g-screen-view').boundingBox())?.height ?? 0;
const inFront = async (name: string): Promise<void> => { await window.page.locator('g-terminal-list .name').getByText(name, { exact: true }).click(); };
/** Whether a model has heard this after so many questions. */
const hears = async (words: string, from: number): Promise<void> => { await expect.poll(() => agents.heard().slice(from).some((one) => one.includes(words)), SOON).toBe(true); };

it('comes with the first workflow. The terminals get another size once, and none when the person goes from one to the next', async () => {
  const before = await high();
  expect([await strip(), await sizes()]).toStrictEqual(['', 0]);
  mkdirSync(path.dirname(SHOP));
  writeFileSync(SHOP, workflow);
  await expect.poll(strip, SOON).toBe('In no workflow Put on a stage Waits for somebody\u2026');
  await expect.poll(sizes, SOON).toBe(1);
  const now = await high();
  expect(before - now).toBe(38);
  await press('Put on a stage');
  await window.page.locator('g-menu button', { hasText: 'Code' }).click();
  await expect.poll(isAt, SOON).toStrictEqual(['Code']);
  await inFront('two');
  await expect.poll(isAt, SOON).toStrictEqual([]);
  await inFront('one');
  expect([await high(), await sizes()]).toStrictEqual([now, 1]);
});

it('a press on a stage moves the card, and what is typed next is for the agent', async () => {
  const from = agents.heard().length;
  const person = handsOf(window, CLAUDE, 'one');
  await press('Test');
  await person.say('answer');
  await hears('for:one', from);
  expect([await isAt(), await sizes()]).toStrictEqual([['Test'], 1]);
  await vi.waitUntil(async () => await window.kind('one') === 'idle', SOON);
  await press('PM');
  await expect.poll(note, SOON).toStrictEqual(['one waits for PM']);
  // It lies over what was said long ago, and not over the line where the person writes.
  expect(await lowest('g-note')).toBeLessThan(await lowest('g-stages') + 60);
  await expect.poll(async () => (await window.says('one')).word, SOON).toBe('waits for PM');
  await window.page.keyboard.press('Alt+z');
  await expect.poll(async () => (await window.says('one')).word, SOON).not.toContain('PM');
  // Nobody reads any more that it was moved, so the next one is for the agent.
  expect(await note()).toStrictEqual([]);
  await window.page.keyboard.press('Alt+z');
  await press('Plan');
  await window.page.locator('g-note button').click();
  await expect.poll(isAt, SOON).toStrictEqual(['Test']);
});

it('the words of a stage are written over the terminal, which keeps its size, and then the keyboard is with the agent', async () => {
  await inFront('two');
  await press('Put on a stage');
  await window.page.locator('g-menu button', { hasText: 'Review' }).click();
  const from = agents.heard().length;
  await press('Tell the agent?');
  const field = window.page.locator('g-stages section input');
  await field.waitFor();
  expect(await field.inputValue()).toBe('/review-code');
  await window.page.keyboard.type('Look at the prices');
  await window.page.keyboard.press('Enter');
  await hears('Look at the prices', from);
  await expect.poll(async () => await field.count(), SOON).toBe(0);
  await vi.waitUntil(async () => await window.kind('two') === 'idle', SOON);
  const now = agents.heard().length;
  await handsOf(window, CODEX, 'two').say('answer');
  await hears('for:two', now);
  expect(await sizes()).toBe(1);
});

it('without any workflow it is gone, and the terminals have their size again', async () => {
  rmSync(SHOP);
  await expect.poll(strip, SOON).toBe('');
  await expect.poll(sizes, SOON).toBe(2);
});
