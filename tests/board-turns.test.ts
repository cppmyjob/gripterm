import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, answerFor, handsOf, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** Whose turn it is, and what stays of a closed terminal, with real agents. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-turns-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;

beforeAll(async () => {
  mkdirSync(at('work'));
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [{ name: 'one', at: 'shop/plan', is: 'running' }, { name: 'gift', at: 'shop/code', is: 'closed' }, { name: 'export', at: 'shop/test', is: 'ended' }]);
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  board = new BoardHands(window);
  await vi.waitUntil(async () => await window.kind('one') === 'idle', SOON);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const cells = async (): Promise<readonly string[]> => await board.cells();
const card = (number: number): ReturnType<OpenedWindow['page']['locator']> => window.page.locator(`g-board [data-lane] [data-card="${number}"]`);
const note = async (): Promise<string> => await window.page.locator('g-board .note span').innerText();
const waiting = async (): Promise<readonly string[]> => (await window.page.locator('header .waiting').allInnerTexts()).map((words) => words.replace(/\s*Alt.*$|\s*\u2303.*$/su, ''));
const toTheBoard = async (): Promise<void> => {
  await window.page.keyboard.press('Alt+a');
  await expect.poll(async () => await board.isOpen(), SOON).toBe(true);
};
const inFront = async (): Promise<string> => await window.page.locator('g-terminal-head h1').innerText();

describe('whose turn it is', () => {
  it('a question goes to somebody else with its card, and nobody is called any more. It is back with the card', async () => {
    await handsOf(window, CODEX, 'one').say('answer');
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('one'));
    await handsOf(window, CODEX, 'one').say('ask');
    await expect.poll(waiting, SOON).toStrictEqual(['1 waits for you']);
    await toTheBoard();
    await board.carry(1, 'shop/plan/PM');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 1', 'shop/code: 2*', 'shop/test: 3']);
    await expect.poll(note, SOON).toBe('one waits for PM');
    await expect.poll(waiting, SOON).toStrictEqual([]);
    expect([await window.says('one'), await window.page.title(), await window.page.locator('g-board .tools .quiet').innerText()]).toStrictEqual([{ word: 'waits for PM', words: expect.stringContaining('git init') as unknown }, 'Gripterm', 'You wait for PM']);
    await board.carry(1, 'shop/plan');
    await expect.poll(waiting, SOON).toStrictEqual(['1 waits for you']);
    await window.page.keyboard.press('Alt+z');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 1', 'shop/code: 2*', 'shop/test: 3']);
    await expect.poll(waiting, SOON).toStrictEqual([]);
  });

  it('two can be waited for at once: the card stands with the first and its name with the other, and one after the other has answered', async () => {
    await board.byMenu(1, /^\s*Waits for QA/u);
    await expect.poll(async () => await window.page.locator('g-lane .stub').allInnerTexts(), SOON).toStrictEqual(['one']);
    expect(await window.says('one')).toMatchObject({ word: 'waits for PM and QA' });
    await card(1).locator('.chip button').first().click();
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/QA: 1', 'shop/code: 2*', 'shop/test: 3']);
    // With the keys to the left: PM, and then the person.
    await card(1).locator('.title').focus();
    await window.page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 1', 'shop/code: 2*', 'shop/test: 3']);
    await expect.poll(async () => await board.chosen(), SOON).toStrictEqual(['1', '1']);
  });

  it('what it asks after that calls the person again, wherever its card stands', async () => {
    await board.pressOn(1);
    await expect.poll(async () => await board.isOpen(), SOON).toBe(false);
    const person = handsOf(window, CODEX, 'one');
    await person.refuse();
    await expect.poll(async () => await window.kind('one'), SOON).toBe('idle');
    await expect.poll(async () => (await window.says('one')).word, SOON).toBe('waits for PM');
    await person.say('ask');
    await expect.poll(waiting, SOON).toStrictEqual(['1 waits for you']);
    await toTheBoard();
    expect([await cells(), await card(1).getAttribute('class')]).toStrictEqual([['shop/plan/PM: 1', 'shop/code: 2*', 'shop/test: 3'], expect.stringContaining('calls')]);
    await board.byMenu(1, /Pass this on to PM too/u);
    await expect.poll(waiting, SOON).toStrictEqual([]);
    await board.pressOn(1);
    await person.refuse();
    await expect.poll(async () => await window.kind('one'), SOON).toBe('idle');
    await toTheBoard();
  });

  it('something that is nobody has a last column, as long as somebody waits for it', async () => {
    const { page } = window;
    const heads = async (): Promise<readonly string[]> => await page.locator('g-lane[data-lane="shop"] .heads .who').allInnerTexts();
    expect(await heads()).toStrictEqual(['You', 'PM', 'QA']);
    await board.byMenu(3, /something else/u);
    await page.keyboard.type('release 2');
    await page.keyboard.press('Enter');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 1', 'shop/code: 2*', 'shop/test/*: 3']);
    expect([await heads(), await page.locator('g-board .tools .quiet').innerText()]).toStrictEqual([['You', 'PM', 'QA', 'Other'], 'You wait for release 2, PM']);
    await board.carry(2, 'shop/code/*');
    await expect.poll(async () => await page.evaluate("document.activeElement.closest('g-naming') !== null"), SOON).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 1', 'shop/code: 2*', 'shop/test/*: 3']);
    await card(3).locator('.chip button').click();
    await expect.poll(heads, SOON).toStrictEqual(['You', 'PM', 'QA']);
  });
});

describe('a closed terminal', () => {
  it('leaves its card with whom it waits for, and goes on from there with the same conversation', async () => {
    const { page } = window;
    await board.byMenu(1, /Close the terminal/u);
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 1*', 'shop/code: 2*', 'shop/test: 3']);
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['export']);
    // Longer than it can be had back as it was.
    await page.waitForTimeout(10_500);
    await board.pressOn(1);
    await expect.poll(async () => await board.isOpen(), SOON).toBe(false);
    expect([await inFront(), await window.names()]).toStrictEqual(['one', ['export', 'one']]);
    await expect.poll(async () => await window.kind('one'), SOON).toBe('idle');
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('one'));
    await expect.poll(async () => (await window.says('one')).word, SOON).toBe('waits for PM');
    await toTheBoard();
    expect(await cells()).toStrictEqual(['shop/plan/PM: 4', 'shop/code: 2*', 'shop/test: 3']);
  });

  it('its card can be moved and taken off, and is had back', async () => {
    await board.carry(2, 'shop/review');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 4', 'shop/review: 2*', 'shop/test: 3']);
    await board.byMenu(2, /Take it off the board/u);
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 4', 'shop/test: 3']);
    await window.page.keyboard.press('Alt+z');
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 4', 'shop/review: 2*', 'shop/test: 3']);
  });

  it('closed at the last stage it leaves its card like at any other', async () => {
    await board.byMenu(3, /Production/u);
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 4', 'shop/review: 2*', 'shop/production: 3']);
    await board.byMenu(3, /Close the terminal/u);
    await expect.poll(note, SOON).toBe('export is closed. Its card stays');
    expect(await cells()).toStrictEqual(['shop/plan/PM: 4', 'shop/review: 2*', 'shop/production: 3*']);
    await window.page.locator('g-board .note button').click();
    await expect.poll(cells, SOON).toStrictEqual(['shop/plan/PM: 4', 'shop/review: 2*', 'shop/production: 3']);
  });

  it('when its agent has thrown the conversation away it says so, and a fresh one begins there', async () => {
    const { page } = window;
    // Nobody has ever said which conversation this one was in.
    await board.pressOn(2);
    await expect.poll(async () => await card(2).getByRole('button', { name: 'Begin anew' }).count(), SOON).toBe(1);
    await page.keyboard.press('Alt+a');
    await window.newTerminal({ name: 'two', agent: CLAUDE.title });
    await expect.poll(async () => await window.kind('two'), SOON).toBe('idle');
    await handsOf(window, CLAUDE, 'two').say('answer');
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('two'));
    await expect.poll(async () => await window.kind('two'), SOON).toBe('idle');
    await toTheBoard();
    await board.byMenu(5, /Demo/u);
    await board.byMenu(5, /Close the terminal/u);
    await expect.poll(cells, SOON).toContain('shop/demo: 5*');
    await page.waitForTimeout(10_500);
    rmSync(at('claude/projects'), { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
    await card(5).getByRole('button', { name: 'Go on' }).click();
    await expect.poll(note, SOON).toContain('is not there any more');
    await card(5).getByRole('button', { name: 'Begin anew' }).click();
    await expect.poll(async () => await board.isOpen(), SOON).toBe(false);
    expect(await inFront()).toBe('two');
    await expect.poll(async () => await window.kind('two'), SOON).toBe('idle');
    expect(await window.screen()).not.toContain(answerFor('two'));
    await toTheBoard();
    expect(await cells()).toContain('shop/demo: 6');
  });
});
