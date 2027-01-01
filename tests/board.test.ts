import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk, watchSizes } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-board-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;
let sizes: () => Promise<number>;

const open = async (): Promise<void> => {
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  board = new BoardHands(window);
};
beforeAll(async () => {
  mkdirSync(at('work'));
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [
    { name: 'coupon', at: 'shop/review', is: 'running' }, { name: 'search', at: 'shop/code', is: 'ended' }, { name: 'history', at: 'shop/code', is: 'ended' },
    { name: 'wishes', is: 'ended' }, { name: 'slow', at: 'writing/draft', is: 'ended' }, { name: 'gift', at: 'shop/plan', is: 'closed' },
  ]);
  agents = await realAgents(root, [at('work')]);
  await open();
  await vi.waitUntil(async () => await window.kind('coupon') === 'idle', SOON);
  sizes = await watchSizes(window);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const cells = async (): Promise<readonly string[]> => await board.cells();
/** On a busy computer the page hears of a new size only a while later. */
async function sizesAtRest(): Promise<number> {
  const before = await sizes();
  await new Promise((resolve) => { setTimeout(resolve, 1000); });
  return await sizes() === before ? before : await sizesAtRest();
}
const note = async (): Promise<string> => await window.page.locator('g-board .note span').innerText();

describe('cards on the board', () => {
  it('stand where they were left the last time, also what is left of a closed terminal', async () => {
    await window.page.keyboard.press('Alt+a');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'writing/draft: 5', '-: 4']);
    // The question in a card and its state are those of the list. Its program may still be starting.
    await expect.poll(async () => await window.page.locator('g-board [data-lane] [data-card="1"] g-state-of').innerText(), SOON).toMatch(/^free/u);
  });

  it('are carried with the mouse: from no workflow to a stage, out of it, and before another one', async () => {
    await board.carry(4, 'shop/test');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'shop/test: 4', 'writing/draft: 5']);
    await expect.poll(note, SOON).toBe('wishes is at \u201CTest\u201D');
    await board.carry(1, 'shop/code', { before: 3 });
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 1 3', 'shop/test: 4', 'writing/draft: 5']);
    await window.page.locator('g-lane .fold').first().click();
    await window.page.locator('g-lane .fold').first().click();
    await board.byMenu(4, /In no workflow/u);
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 1 3', 'writing/draft: 5', '-: 4']);
  });

  it('are taken back with the button and with the key, one step after the other, and stand before the same one again', async () => {
    const { page } = window;
    await page.locator('g-board .note button').click();
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 1 3', 'shop/test: 4', 'writing/draft: 5']);
    await page.keyboard.press('Alt+z');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'shop/test: 4', 'writing/draft: 5']);
    await page.keyboard.press('Alt+z');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'writing/draft: 5', '-: 4']);
  });

  it('Escape puts a carried one back where it was', async () => {
    const { page } = window;
    await board.carry(3, 'shop/test', { holds: true });
    expect(await page.locator('g-card.ghost').count()).toBe(1);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect([await page.locator('g-card.ghost').count(), await board.isOpen()]).toStrictEqual([0, true]);
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'writing/draft: 5', '-: 4']);
  });

  it('a board that is too high rolls on while one is carried to its edge', async () => {
    const { page } = window;
    await page.setViewportSize({ width: 1536, height: 560 });
    const rolls = await board.box('g-board .rolls');
    await board.carry(2, 'shop/code', { holds: true });
    await page.mouse.move(600, rolls.y + rolls.height - 12, { steps: 4 });
    const publish = 'g-board [data-lane="writing"] [data-stage="publish"] [data-cell]';
    await expect.poll(async () => { const { y, height } = await board.box(publish); return y + height < rolls.y + rolls.height - 60; }, SOON).toBe(true);
    // Away from the edge first: as long as the mouse is there the board rolls on.
    await page.mouse.move(600, rolls.y + rolls.height / 2);
    const to = await board.box(publish);
    await page.mouse.move(to.x + 60, to.y + 14, { steps: 4 });
    await page.mouse.up();
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 3', 'shop/review: 1', 'writing/draft: 5', 'writing/publish: 2', '-: 4']);
    await page.setViewportSize({ width: 1536, height: 900 });
    await page.keyboard.press('Alt+z');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'writing/draft: 5', '-: 4']);
  });

  it('go without a mouse too: Shift with the arrows, and M with a number. The keyboard stays on the card', async () => {
    const { page } = window;
    await page.locator('g-board [data-lane] [data-card="1"] .title').focus();
    await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/fixes: 1', 'writing/draft: 5', '-: 4']);
    await page.keyboard.down('Shift');
    for (const way of ['ArrowUp', 'ArrowUp', 'ArrowUp']) await page.keyboard.press(way);
    await page.keyboard.up('Shift');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 1 6*', 'shop/code: 2 3', 'writing/draft: 5', '-: 4']);
    await page.keyboard.press('m');
    await page.locator('g-menu').waitFor(SOON);
    await page.keyboard.press('7');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/demo: 1', 'writing/draft: 5', '-: 4']);
    await expect.poll(async () => await board.chosen(), SOON).toStrictEqual(['1', '1']);
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => await board.chosen(), SOON).not.toStrictEqual(['1', '1']);
    // The three steps on the way with Shift were one.
    for (const place of ['shop/plan: 1 6*', 'shop/fixes: 1', 'shop/review: 1']) {
      await page.keyboard.press('Alt+z');
      await expect.poll(cells, SOON).toContain(place);
    }
  });
});

describe('the menus of the board', () => {
  /** What the mouse would meet in the middle of every line. */
  const isAbove = async (): Promise<boolean> => await window.page.evaluate("[...document.querySelectorAll('g-menu button')].every((line) => { const { x, y, width, height } = line.getBoundingClientRect(); return document.elementFromPoint(x + width / 2, y + height / 2)?.closest('g-menu button') === line; })");

  it.each(['g-board [data-lane] [data-card="1"] .move', 'g-lane .dots'])('lie above everything, and a press beside one only shuts it: %s', async (button) => {
    const { page } = window;
    await page.locator(button).first().click();
    await page.locator('g-menu').waitFor(SOON);
    expect(await isAbove()).toBe(true);
    await board.pressOn(5);
    await expect.poll(async () => await page.locator('g-menu').count(), SOON).toBe(0);
    expect(await board.isOpen()).toBe(true);
  });

  it('a card goes from one workflow to the other and back', async () => {
    await board.byMenu(3, /Blog post/u);
    await window.page.locator('g-menu button', { hasText: /Facts/u }).click();
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2', 'shop/review: 1', 'writing/draft: 5', 'writing/facts: 3', '-: 4']);
    await window.page.keyboard.press('Alt+z');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'writing/draft: 5', '-: 4']);
  });
});

describe('the terminals of the cards', () => {
  it('close from there, and leave their cards. One is back with the key as long as anybody can have it back', async () => {
    const { page } = window;
    await page.locator('g-board [data-lane] [data-card="1"] .title').focus();
    await page.keyboard.press('Alt+x');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['search', 'history', 'wishes', 'slow']);
    await expect.poll(async () => await board.isOpen(), SOON).toBe(true);
    await page.keyboard.press('Alt+z');
    await expect.poll(async () => await window.kind('coupon'), SOON).toBe('idle');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'writing/draft: 5', '-: 4']);
  });

  it('all that has given the terminal below no other size', async () => {
    // The terminal that was closed and is back comes to the front with this, and has another room than the one before.
    for (let time = 0; time < 2; time += 1) await window.page.keyboard.press('Alt+a');
    const once = await sizesAtRest();
    await window.page.keyboard.press('Alt+a');
    await window.page.keyboard.press('Alt+a');
    await board.carry(1, 'shop/test');
    await window.page.keyboard.press('Alt+z');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'writing/draft: 5', '-: 4']);
    expect(await sizesAtRest()).toBe(once);
  });
});

describe('the files of the workflows', () => {
  const file = at('data/workflows/shop.json');
  const wrong = async (): Promise<string> => (await window.page.locator('g-lane .wrong').allInnerTexts()).join('\n');

  it('are the own ones of the person: what they change there is on the board, and one that cannot be read says where', async () => {
    const text = readFileSync(file, 'utf8');
    writeFileSync(file, text.replace('"name": "Code"', '"name": "Building"').replace('"name": "Building"', '"id": "code", "name": "Building"'));
    await expect.poll(async () => await window.page.locator('g-lane .box b').allInnerTexts(), SOON).toContain('Building');
    writeFileSync(file, text.replace('"version": 1,', '"version": 1'));
    await expect.poll(wrong, SOON).toMatch(/shop\.json cannot be read, line 3\./u);
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'writing/draft: 5', '-: 4']);
    // Without the stage its cards stand below, and with it they are back.
    writeFileSync(file, text.replace(/\s*\{\s*"name": "Code"\s*\},/u, ''));
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/review: 1', 'writing/draft: 5', '-: 2 3 4']);
    expect(await window.page.locator('g-board .gone').count()).toBe(2);
    writeFileSync(file, text);
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'writing/draft: 5', '-: 4']);
    expect(await wrong()).toBe('');
  });

  it('the next time the window opens on the board, and everybody stands where they stood', async () => {
    await board.carry(4, 'shop/demo');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'shop/demo: 4', 'writing/draft: 5']);
    await window.page.locator('g-lane .fold').first().click();
    expect((await window.close()).code).toBe(0);
    await open();
    await expect.poll(async () => await board.isOpen(), SOON).toBe(true);
    await expect.poll(async () => await window.page.locator('g-lane .folded').innerText(), SOON).toBe('Plan 1 \u00B7 Code 2 \u00B7 Review 1 \u00B7 Demo 1');
    await window.page.locator('g-lane .fold').first().click();
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan: 6*', 'shop/code: 2 3', 'shop/review: 1', 'shop/demo: 4', 'writing/draft: 5']);
    await expect.poll(async () => await window.kind('coupon'), SOON).toBe('idle');
    expect((await window.close()).code).toBe(0);
  });
});
