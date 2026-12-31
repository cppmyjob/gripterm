import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, realAgents } from './real-agents.ts';
import { BoardHands, fileOf, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** How the board lies in the window. Nobody runs here: all of these have ended. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-widths-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;

beforeAll(async () => {
  mkdirSync(at('work'));
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [
    ...['one', 'two', 'three', 'four', 'five'].map((name) => ({ name, at: 'shop/code', is: 'ended' }) as const), { name: 'a very long name that nobody can read in one line of a card', at: 'shop/plan', is: 'ended' }, { name: 'seven', at: 'writing/draft', is: 'closed' }, { name: 'eight', is: 'ended' },
  ]);
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  board = new BoardHands(window);
  await window.page.keyboard.press('Alt+a');
  await vi.waitUntil(async () => await board.isOpen(), SOON);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

/** The columns of the first lane: the stages, the own one, PM and QA. */
const columns = async (): Promise<readonly number[]> => await window.page.evaluate("[...document.querySelector('g-lane').querySelectorAll('.rail')].map((one) => Math.round(one.getBoundingClientRect().width))");
const widths = (): unknown => fileOf(at('data'), 'shop').widths;
const edge = (place: number): string => `g-lane[data-lane="shop"] .rail:nth-child(${place + 1}) .edge`;
async function pull(place: number, by: number): Promise<void> {
  const { mouse } = window.page;
  const { x, y } = await board.box(edge(place));
  await mouse.move(x + 4, y + 60);
  await mouse.down();
  await mouse.move(x + 4 + by / 2, y + 70);
  await mouse.move(x + 4 + by, y + 70);
  await mouse.up();
}

describe('the edge between two columns', () => {
  it('makes one of them wider and the other narrower, and the file of the workflow has it. All others stand', async () => {
    const was = await columns();
    const [stages = 0, own = 0, pm = 0, qa = 0] = was;
    await pull(3, 90);
    await expect.poll(columns, SOON).toStrictEqual([stages, own, pm + qa - 104, 104]);
    await expect.poll(widths, SOON).toStrictEqual({ PM: pm + qa - 104, QA: 104 });
    // Taken back it is as before, also in the file.
    await window.page.keyboard.press('Alt+z');
    await expect.poll(columns, SOON).toStrictEqual(was);
    expect(widths()).toBeUndefined();
  });

  it('goes with the arrows too, and two presses bring the usual width back', async () => {
    const [stages = 0, own = 0] = await columns();
    await pull(1, 50);
    await expect.poll(async () => (await columns()).slice(0, 2), SOON).toStrictEqual([stages + 50, own - 50]);
    await window.page.locator(edge(1)).focus();
    await window.page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await columns()).slice(0, 2), SOON).toStrictEqual([stages + 34, own - 34]);
    await expect.poll(widths, SOON).toStrictEqual({ stages: stages + 34 });
    await window.page.locator(edge(1)).dblclick({ position: { x: 4, y: 80 } });
    await expect.poll(async () => (await columns()).slice(0, 2), SOON).toStrictEqual([stages, own]);
    await expect.poll(widths, SOON).toBeUndefined();
  });

  it('all columns are as wide as usual again with one press', async () => {
    const was = await columns();
    await pull(2, -60);
    await pull(3, 20);
    await expect.poll(columns, SOON).not.toStrictEqual(was);
    await window.page.locator('g-lane .dots').first().click();
    await window.page.locator('g-menu button', { hasText: /All columns/u }).click();
    await expect.poll(columns, SOON).toStrictEqual(was);
    await expect.poll(widths, SOON).toBeUndefined();
  });
});

describe('the cards of a stage', () => {
  it('stand from left to right, and then down. The wider their column, the more of them in one line', async () => {
    await expect.poll(async () => await board.lines('shop/code'), SOON).toStrictEqual([[1, 2, 3, 4], [5]]);
    await pull(2, -200);
    await expect.poll(async () => await board.lines('shop/code'), SOON).toStrictEqual([[1, 2, 3], [4, 5]]);
  });

  it('one goes between two others, and a line shows where', async () => {
    await board.carry(5, 'shop/code', { before: 2, holds: true });
    expect(await window.page.evaluate("(({ offsetWidth, offsetHeight }) => offsetWidth < offsetHeight)(document.querySelector('g-board .gap'))")).toBe(true);
    await window.page.mouse.up();
    await expect.poll(async () => await board.lines('shop/code'), SOON).toStrictEqual([[1, 5, 2], [3, 4]]);
    await window.page.keyboard.press('Alt+z');
    await expect.poll(async () => await board.lines('shop/code'), SOON).toStrictEqual([[1, 2, 3], [4, 5]]);
  });
});

describe('however narrow the window is, and however large its text', () => {
  /** What goes off to the side: the board, a lane, or something in a card. */
  const OVER = `(() => {
    const bad = [];
    for (const one of document.querySelectorAll('g-board .rolls, g-board .table')) if (one.scrollWidth > one.clientWidth + 1) bad.push(one.className);
    const right = document.querySelector('g-board').getBoundingClientRect().right;
    if (right > innerWidth + 1) bad.push('the board');
    for (const card of document.querySelectorAll('g-board [data-lane] g-card')) {
      const [here, cell] = [card.getBoundingClientRect(), card.closest('[data-cell]').getBoundingClientRect()];
      if (here.right > cell.right + 1 || here.width < 90) bad.push('card ' + card.dataset.card);
      for (const part of card.querySelectorAll('.title, .line, .words')) if (part.getBoundingClientRect().right > here.right + 1) bad.push(card.dataset.card + ' ' + part.className);
    }
    return bad;
  })()`;
  const isStacked = async (): Promise<boolean> => await window.page.evaluate("document.querySelector('g-lane .table').classList.contains('stacked')");

  it.each([[1920, false], [1366, false], [1100, false], [760, false], [560, true], [420, true]] as const)('at %i points nothing goes off to the side', async (width, stacked) => {
    await window.page.setViewportSize({ width, height: 800 });
    await expect.poll(isStacked, SOON).toBe(stacked);
    expect(await window.page.evaluate(OVER)).toStrictEqual([]);
  });

  it('nor at any width where the columns give way', async () => {
    const over: string[] = [];
    for (let width = 690; width >= 570; width -= 6) {
      await window.page.setViewportSize({ width, height: 800 });
      await window.page.evaluate('new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(done); }); })');
      over.push(...(await window.page.evaluate<readonly string[]>(OVER)).map((what) => `${width}: ${what}`));
    }
    expect(over).toStrictEqual([]);
  });

  it.each([80, 150, 200])('nor with everything at %i %', async (rest) => {
    const { page } = window;
    await page.setViewportSize({ width: 1536, height: 900 });
    await window.choose(14, rest);
    expect([await window.page.evaluate(OVER), await board.isOpen()]).toStrictEqual([[], true]);
    // The mouse meets what it points at: a card goes to the stage below it, and its menu stands at its button.
    await board.carry(7, 'writing/facts');
    await expect.poll(async () => await board.cells(), SOON).toContain('writing/facts: 7*');
    await page.keyboard.press('Alt+z');
    await expect.poll(async () => await board.cells(), SOON).toContain('writing/draft: 7*');
    await board.pressOn(6, '.move');
    await page.locator('g-menu').waitFor(SOON);
    const [button, menu, height] = [await board.box('g-board [data-lane] [data-card="6"] .move'), await board.box('g-menu'), await page.evaluate<number>('innerHeight')];
    // Below its button, above it, or as high as it has to be to be seen whole.
    expect(Math.min(...[menu.y - button.y - button.height, button.y - menu.y - menu.height, height - menu.y - menu.height].map(Math.abs))).toBeLessThan(24);
    await page.keyboard.press('Escape');
  });
});
