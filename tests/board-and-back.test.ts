import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, answerFor, handsOf, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** From the board into a terminal, and back to where the board was left. Two agents are real, the others have ended. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-back-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;

beforeAll(async () => {
  mkdirSync(at('work'));
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [
    { name: 'one', at: 'shop/plan', is: 'running' }, { name: 'two', at: 'shop/test', is: 'running' },
    ...['three', 'four', 'five', 'six'].map((name) => ({ name, at: 'shop/code', is: 'ended' }) as const), { name: 'seven', at: 'writing/draft', is: 'ended' }, { name: 'eight', is: 'ended' },
  ]);
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1200, height: 700 });
  board = new BoardHands(window);
  for (const name of ['one', 'two']) await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const inFront = async (): Promise<string> => await window.page.locator('g-terminal-head h1').innerText();
const isInTheTerminal = async (): Promise<boolean> => await window.page.evaluate("document.activeElement?.classList.contains('xterm-helper-textarea') ?? false");
const toTheBoard = async (): Promise<void> => {
  await window.page.keyboard.press('Alt+a');
  await expect.poll(async () => await board.isOpen(), SOON).toBe(true);
};
const isIn = async (name: string): Promise<void> => { await expect.poll(async () => [await board.isOpen(), await inFront(), await isInTheTerminal()], SOON).toStrictEqual([false, name, true]); };

describe('from the board into a terminal', () => {
  it('a press on a card leads there, and what is typed goes to its agent. Back on the board its card is outlined and has the keyboard', async () => {
    await toTheBoard();
    await board.pressOn(2);
    await isIn('two');
    await handsOf(window, CODEX, 'two').say('answer');
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('two'));
    await toTheBoard();
    expect(await board.chosen()).toStrictEqual(['2', '2']);
  });

  it('the second press of a double click does nothing there: not in the list, not on the terminal, not on its buttons', async () => {
    // Below these cards stand, a moment later, the list, the name of the terminal, and its words.
    for (const [number, name] of [[1, 'one'], [3, 'three'], [4, 'four'], [2, 'two'], [7, 'seven'], [8, 'eight']] as const) {
      const title = window.page.locator(`g-board [data-lane] [data-card="${number}"] .title b`);
      await title.scrollIntoViewIfNeeded();
      await title.dblclick();
      await expect.poll(async () => [await board.isOpen(), await inFront()], SOON).toStrictEqual([false, name]);
      expect(await window.page.evaluate("[String(getSelection()), document.querySelectorAll('g-close-question, g-new-terminal, input').length]")).toStrictEqual(['', 0]);
      await toTheBoard();
    }
    expect((await window.names()).length).toBe(8);
    // And with the button above it opens once.
    await window.page.keyboard.press('Alt+1');
    await window.page.waitForTimeout(800);
    await window.page.locator('header .board').dblclick();
    await expect.poll(async () => await board.isOpen(), SOON).toBe(true);
  });

  it('the board stands where it was left', async () => {
    await window.page.setViewportSize({ width: 1200, height: 500 });
    const place = async (): Promise<number> => await window.page.evaluate("document.querySelector('g-board .rolls').scrollTop");
    await window.page.evaluate("document.querySelector('g-board .rolls').scrollTop = 230");
    await expect.poll(place, SOON).toBe(230);
    // The first one that is wholly to be seen there.
    const number = await window.page.evaluate<number>(`(() => {
      const [from, to] = [document.querySelector('g-lane .heads').getBoundingClientRect().bottom, document.querySelector('g-board .rolls').getBoundingClientRect().bottom];
      return Number([...document.querySelectorAll('g-board [data-lane] [data-card]')].find((card) => { const { top, bottom } = card.getBoundingClientRect(); return top > from && bottom < to; }).dataset.card);
    })()`);
    await board.pressOn(number);
    await expect.poll(async () => await board.isOpen(), SOON).toBe(false);
    await toTheBoard();
    expect([await place(), await board.chosen()]).toStrictEqual([230, [`${number}`, `${number}`]]);
  });

  it('a card one comes to with the arrows stands clear of the names of the columns', async () => {
    const { page } = window;
    const gap = async (): Promise<number> => await page.evaluate("document.activeElement.closest('g-card').getBoundingClientRect().top - document.querySelector('g-lane .heads').getBoundingClientRect().bottom");
    await page.locator('g-board [data-lane] [data-card="7"] .title').focus();
    // Up to the first one of all: from there no arrow leads on.
    for (let before: string | null = null, now: string | null = '7'; now !== before;) {
      [before] = [now];
      await page.keyboard.press('ArrowUp');
      await board.still();
      [now = null] = await board.chosen();
      expect([await board.chosen(), await gap() >= 0]).toStrictEqual([[now, now], true]);
    }
    expect((await board.chosen())[0]).toBe('1');
    await page.setViewportSize({ width: 1200, height: 700 });
  });

  it('Enter leads there too, and Escape is for the agent then. A number leads from the board and from a terminal', async () => {
    const { page } = window;
    await page.locator('g-board [data-lane] [data-card="1"] .title').focus();
    await page.keyboard.press('Enter');
    await isIn('one');
    await page.keyboard.press('Escape');
    expect(await board.isOpen()).toBe(false);
    await toTheBoard();
    expect(await board.chosen()).toStrictEqual(['1', '1']);
    await page.keyboard.press('Alt+2');
    await isIn('two');
    await page.keyboard.press('Alt+1');
    await isIn('one');
  });
});

describe('who waits', () => {
  it('leads right into the terminal, from the board and from a terminal, and in the end back to the board', async () => {
    const { page } = window;
    const count = page.locator('header .waiting');
    for (const [key, name] of [['Alt+1', 'one'], ['Alt+2', 'two']] as const) {
      await page.keyboard.press(key);
      await handsOf(window, CODEX, name).say('ask');
    }
    await toTheBoard();
    await expect.poll(async () => await count.allInnerTexts(), SOON).toMatchObject([expect.stringContaining('2 wait for you')]);
    await expect.poll(async () => await page.locator('g-board [data-lane] g-card.calls').count(), SOON).toBe(2);
    await count.click();
    await expect.poll(async () => await board.isOpen(), SOON).toBe(false);
    const first = await inFront();
    await handsOf(window, CODEX, first).refuse();
    await expect.poll(async () => await count.allInnerTexts(), SOON).toMatchObject([expect.stringContaining('1 waits for you')]);
    await page.keyboard.press('Alt+j');
    await expect.poll(inFront, SOON).toBe(first === 'one' ? 'two' : 'one');
    await handsOf(window, CODEX, first === 'one' ? 'two' : 'one').refuse();
    await expect.poll(async () => await count.count(), SOON).toBe(0);
    await page.keyboard.press('Alt+j');
    await expect.poll(async () => await board.isOpen(), SOON).toBe(true);
  });

  it('on the board the key does nothing in Claude Code, and leads back to the board from there', async () => {
    const { page } = window;
    // The form is there although the board was, and afterwards the board is there again.
    await window.newTerminal({ name: 'nine', agent: CLAUDE.title });
    await expect.poll(async () => await board.isOpen(), SOON).toBe(true);
    await expect.poll(async () => await window.kind('nine'), SOON).toBe('idle');
    await page.locator('g-board [data-lane=""] [data-card="9"] .title').click();
    await isIn('nine');
    await page.keyboard.type('fix the cart', { delay: 45 });
    await expect.poll(async () => await window.screen(), SOON).toContain('fix the cart');
    await toTheBoard();
    // What was written there and not sent is said above, and leads back there.
    await page.locator('header .unsent').click();
    await isIn('nine');
    expect(await window.screen()).toContain('fix the cart');
  });
});

describe('the names above the list', () => {
  const names = async (): Promise<readonly string[]> => await window.page.evaluate("[...document.querySelectorAll('g-names button')].map((one) => (one.ariaPressed === 'true' ? '> ' : '') + one.querySelector('.title').textContent + ' ' + one.querySelector('.count').textContent)");
  const pick = async (name: string): Promise<void> => { await window.page.locator('g-names button', { hasText: name }).click(); };
  const listed = async (): Promise<readonly string[]> => await window.page.evaluate("[...document.querySelectorAll('g-terminal-list li')].map((row) => row.querySelector('.place').textContent + ' ' + row.querySelector('.name').textContent)");

  it('leave the terminals of one workflow in the list, with their numbers, and the person writes to one of them. A number, a card and the last one that is closed lead to others', async () => {
    const { page } = window;
    // The one they have worked with there the last.
    for (const number of ['1', '8']) await page.keyboard.press(`Alt+${number}`);
    expect(await names()).toStrictEqual(['> All 9', 'Shop 6', 'Blog post 1', 'In no workflow 2']);
    await pick('Shop');
    await isIn('one');
    expect([await names(), await listed()]).toStrictEqual([['All 9', '> Shop 6', 'Blog post 1', 'In no workflow 2'], ['1 one', '2 two', '3 three', '4 four', '5 five', '6 six']]);
    await page.keyboard.press('Alt+7');
    await expect.poll(listed, SOON).toStrictEqual(['7 seven']);
    await toTheBoard();
    await board.pressOn(8);
    await expect.poll(listed, SOON).toStrictEqual(['8 eight', '9 nine']);
    // It is the only one of its workflow.
    await pick('Blog post');
    await page.keyboard.press('Alt+x');
    await expect.poll(async () => [await listed(), await names()], SOON).toStrictEqual([['7 eight', '8 nine'], ['All 8', 'Shop 6', '> In no workflow 2']]);
    await page.keyboard.press('Alt+z');
    await expect.poll(async () => [await listed(), await names()], SOON).toStrictEqual([['7 seven'], ['All 9', 'Shop 6', '> Blog post 1', 'In no workflow 2']]);
    await pick('All');
    await expect.poll(async () => (await listed()).length, SOON).toBe(9);
  });
});
