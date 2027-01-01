import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, answerFor, handsOf, realAgents } from './real-agents.ts';
import { BoardHands } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** The agents are at work already when the person makes their first workflow. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-first-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;
beforeAll(async () => {
  mkdirSync(at('work'));
  // A model that says where it is whenever it has the tool for that.
  agents = await realAgents(root, [at('work')], {}, { does: ({ whole }) => {
    if (!whole.includes('go on to the review')) return null;
    return whole.includes('This terminal is at') ? 'It is under review.' : { tool: 'move_to_stage', input: { stage: 'Review' } };
  } });
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  board = new BoardHands(window);
  for (const { name, title } of [{ name: 'one', title: CLAUDE.title }, { name: 'two', title: CODEX.title }]) {
    await window.newTerminal({ name, agent: title });
    await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON);
  }
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const press = async (key: string): Promise<void> => { await window.page.keyboard.press(key); };
const told = async (number: number): Promise<readonly string[]> => await window.page.locator(`g-board [data-lane] [data-card="${number}"] .aside`).allInnerTexts();

it('Claude Code hears of the board by itself, and moves its card with the next thing it does. Of Codex it is said that it has to be started again', async () => {
  const { page } = window;
  await press('Alt+a');
  await page.locator('g-new-workflow textarea').fill('Plan\nCode\nReview');
  await page.locator('#flow-name').fill('Shop');
  await page.locator('g-new-workflow button.main').click();
  await expect.poll(async () => await page.locator('g-board [data-lane="shop"]').count(), SOON).toBe(1);
  for (const number of [1, 2]) await board.byMenu(number, /Code/u);
  await expect.poll(async () => await board.cells(), SOON).toStrictEqual(['shop/code: 1 2']);
  await expect.poll(async () => [await told(1), await told(2)], SOON).toStrictEqual([[], ['Its agent hears of the board when it is started again']]);
  await page.locator('g-lane[data-lane="shop"] button').getByText('Edit', { exact: true }).click();
  expect(await page.locator('g-edited-lane header p').last().innerText()).toBe('two hears of it when it is started again');
  await page.locator('g-edited-lane').getByText('Done', { exact: true }).click();
  await press('Alt+a');
  await page.locator('g-terminal-list .name').getByText('one', { exact: true }).click();
  await handsOf(window, CLAUDE, 'one').write('go on to the review');
  await press('Alt+a');
  await expect.poll(async () => await board.cells(), SOON).toStrictEqual(['shop/code: 2', 'shop/review: 1']);
});

it('Codex knows it as soon as it is started again', async () => {
  // Where nobody has said a word there is nothing to go on with.
  await press('Alt+a');
  await window.page.locator('g-terminal-list .name').getByText('two', { exact: true }).click();
  await handsOf(window, CODEX, 'two').say('answer');
  await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('two'));
  await expect.poll(async () => await window.kind('two'), SOON).toBe('idle');
  await press('Alt+a');
  await board.byMenu(2, /Close the terminal/u);
  await expect.poll(async () => await board.cells(), SOON).toStrictEqual(['shop/code: 2*', 'shop/review: 1']);
  await window.page.waitForTimeout(10_500);
  await board.pressOn(2, '.on-again');
  await expect.poll(async () => await board.isOpen(), SOON).toBe(false);
  await expect.poll(async () => await window.kind('two'), SOON).toBe('idle');
  await handsOf(window, CODEX, 'two').write('go on to the review');
  await press('Alt+a');
  await expect.poll(async () => await board.cells(), SOON).toStrictEqual(['shop/review: 1 3']);
  expect(await window.page.locator('g-board .aside').count()).toBe(0);
});
