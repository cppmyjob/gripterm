import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CODEX, answerFor, handsOf, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** From the last stage into the list of what is done, and out of it the next day. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-done-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;
const open = async (): Promise<void> => {
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1366, height: 800 });
  board = new BoardHands(window);
};

beforeAll(async () => {
  mkdirSync(at('work'));
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [{ name: 'the cart', at: 'shop/pr', is: 'running' }, { name: 'the prices', at: 'shop/demo', is: 'closed' }]);
  agents = await realAgents(root, [at('work')]);
  await open();
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const inList = async (): Promise<readonly string[]> => await window.page.locator('g-done-list .one b').allInnerTexts();
const count = async (): Promise<readonly string[]> => await window.page.locator('g-lane[data-lane="shop"] header p button').allInnerTexts();
const isInFront = async (name: string): Promise<void> => { await expect.poll(async () => [await board.isOpen(), await window.page.locator('g-terminal-head h1').innerText()], SOON).toStrictEqual([false, name]); };

it('a card whose terminal was closed goes into the list of its workflow, one that was only taken off does not, and what is done can be had back', async () => {
  const { page } = window;
  await vi.waitUntil(async () => await window.kind('the cart') === 'idle', SOON);
  await handsOf(window, CODEX, 'cart').say('answer');
  await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('cart'));
  await vi.waitUntil(async () => await window.kind('the cart') === 'idle', SOON);
  await page.keyboard.press('Alt+x');
  await expect.poll(async () => await page.locator('g-leaving-one').allInnerTexts(), SOON).toMatchObject([expect.stringContaining('the cart is closed. Its card stays')]);
  await page.keyboard.press('Alt+a');
  await expect.poll(async () => await board.cells(), SOON).toStrictEqual(['shop/pr: 1*', 'shop/demo: 2*']);
  for (const number of [1, 2]) await page.locator(`g-board [data-card="${number}"] button`, { hasText: 'Done' }).click();
  await expect.poll(async () => [await board.cells(), await count()], SOON).toStrictEqual([[], ['2 done']]);
  await page.keyboard.press('Alt+z');
  await expect.poll(async () => [await board.cells(), await count()], SOON).toStrictEqual([['shop/demo: 2*'], ['1 done']]);
  await page.locator('g-lane[data-lane="shop"] header p button').click();
  await expect.poll(inList, SOON).toStrictEqual(['the cart']);
  await page.keyboard.press('Escape');
  const files = readdirSync(at('data/done'));
  expect([files.length, readFileSync(at(`data/done/${files[0]}`), 'utf8').trim().split('\n').map((line) => (JSON.parse(line) as { readonly name: string }).name)]).toStrictEqual([1, ['the cart']]);
});

it('the next day it is still there. Opened again its card is where it was, and the same conversation goes on', async () => {
  await window.close();
  await window.end();
  await open();
  const { page } = window;
  await expect.poll(async () => await board.isOpen(), SOON).toBe(true);
  await expect.poll(count, SOON).toStrictEqual(['1 done']);
  await page.locator('g-lane[data-lane="shop"] header p button').click();
  await page.locator('g-done-list .one', { hasText: 'the cart' }).click();
  await page.locator('g-done-list button', { hasText: 'Open again' }).click();
  await isInFront('the cart');
  await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('cart'));
  await page.keyboard.press('Alt+a');
  await expect.poll(async () => [await board.cells(), await count()], SOON).toStrictEqual([['shop/pr: 3', 'shop/demo: 2*'], []]);
});
