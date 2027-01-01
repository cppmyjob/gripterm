import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** The words of a stage and the real agents: what they hear, and that they hear nothing by itself. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-words-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;

beforeAll(async () => {
  // One command that the first agent knows.
  mkdirSync(at('work/.claude/commands'), { recursive: true });
  writeFileSync(at('work/.claude/commands/known.md'), 'These are the words of the known one.\n');
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [{ name: 'two', at: 'shop/plan', is: 'running' }]);
  const shop = JSON.parse(readFileSync(at('data/workflows/shop.json'), 'utf8')) as { stages: { name: string; say?: string }[] };
  for (const stage of shop.stages) stage.say = { Code: '/known', Review: '/review-the-code now', Test: 'Try it out' }[stage.name] ?? '';
  writeFileSync(at('data/workflows/shop.json'), JSON.stringify(shop));
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  board = new BoardHands(window);
  await vi.waitUntil(async () => await window.kind('two') === 'idle', SOON);
  await window.newTerminal({ name: 'one', agent: 'Claude Code' });
  await vi.waitUntil(async () => await window.kind('one') === 'idle', SOON);
  await window.page.keyboard.press('Alt+a');
  await vi.waitUntil(async () => await board.isOpen(), SOON);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const cells = async (): Promise<readonly string[]> => await board.cells();
const offer = (number: number): ReturnType<OpenedWindow['page']['locator']> => window.page.locator(`g-board [data-lane] [data-card="${number}"] g-offer`);
const words = async (number: number): Promise<string> => await offer(number).locator('input').inputValue();
const send = async (number: number): Promise<void> => { await offer(number).locator('button.main').click(); };
/** Until a model has heard this after so many questions. When it does not, the board and that terminal are to tell why. */
async function hears(number: number, text: string, from: number): Promise<void> {
  try {
    await vi.waitUntil(() => agents.heard().slice(from).some((one) => one.includes(text)), SOON);
  } catch {
    const [offers, where] = [await window.page.locator('g-offer').allInnerTexts(), await cells()];
    await window.page.keyboard.press(`Alt+${number}`);
    throw new Error(`No model has heard "${text}". The board: ${JSON.stringify({ offers, where, kinds: [await window.kind('two'), await window.kind('one')] })}\nThe terminal:\n${await window.screen()}`);
  }
}

describe('the words of a stage', () => {
  it('are offered when a card is carried there, and go as the person has written them. Before that nobody hears anything', async () => {
    await board.carry(1, 'shop/test');
    await expect.poll(async () => await words(1), SOON).toBe('Try it out');
    const before = agents.heard().length;
    await offer(1).locator('input').fill('Try it out with two coupons');
    // It is there again after a look at the terminal, and after the page was loaded anew it is offered as the stage has it.
    await window.page.keyboard.press('Alt+a');
    await window.page.keyboard.press('Alt+a');
    expect([await words(1), agents.heard().length]).toStrictEqual(['Try it out with two coupons', before]);
    await window.page.reload();
    await expect.poll(async () => await words(1), SOON).toBe('Try it out');
    await offer(1).locator('input').fill('Try it out with two coupons');
    await window.page.keyboard.press('Enter');
    await hears(1, 'Try it out with two coupons', before);
    await expect.poll(async () => await offer(1).count(), SOON).toBe(0);
    await vi.waitUntil(async () => await window.kind('two') === 'idle', SOON);
  });

  it('a command that Codex does not know goes to it as a plain text', async () => {
    const before = agents.heard().length;
    await board.carry(1, 'shop/review');
    await expect.poll(async () => await words(1), SOON).toBe('/review-the-code now');
    await send(1);
    await hears(1, '/review-the-code now', before);
    await expect.poll(async () => await offer(1).count(), SOON).toBe(0);
    await vi.waitUntil(async () => await window.kind('two') === 'idle', SOON);
  });

  it('Claude Code hears a command it knows, and throws one away that it does not. Then the offer stays, and says so', async () => {
    const before = agents.heard().length;
    await board.carry(2, 'shop/code');
    await expect.poll(async () => await words(2), SOON).toBe('/known');
    await send(2);
    await hears(2, 'These are the words of the known one.', before);
    await expect.poll(async () => await offer(2).count(), SOON).toBe(0);
    await vi.waitUntil(async () => await window.kind('one') === 'idle', SOON);
    const now = agents.heard().length;
    await board.carry(2, 'shop/review');
    await send(2);
    await expect.poll(async () => await offer(2).locator('[role=status]').allInnerTexts(), SOON).toStrictEqual(['Its agent has not begun to work on that. Have a look at its terminal.']);
    expect(agents.heard().slice(now).some((one) => one.includes('review-the-code'))).toBe(false);
    await offer(2).locator('button', { hasText: 'Not now' }).click();
    await expect.poll(async () => await offer(2).count(), SOON).toBe(0);
  });
});

it('a new terminal begins at a stage with its words, and the person is back on the board', async () => {
  const before = agents.heard().length;
  await window.page.locator('[aria-label="New terminal at Code"]').click();
  const form = window.page.locator('g-new-terminal');
  await form.waitFor();
  expect([await form.locator('.at').innerText(), await form.locator('textarea').inputValue()]).toStrictEqual([expect.stringContaining('At \u201CCode\u201D of Shop'), '/known']);
  await form.getByLabel('Claude Code', { exact: true }).click();
  await form.locator('[name=name]').fill('three');
  await window.page.keyboard.press('Enter');
  await expect.poll(async () => await board.isOpen(), SOON).toBe(true);
  await expect.poll(cells, SOON).toStrictEqual(['shop/code: 3', 'shop/review: 1 2']);
  await hears(3, 'These are the words of the known one.', before);
  expect([await offer(3).count(), await board.chosen()]).toStrictEqual([0, ['3', '3']]);
});
