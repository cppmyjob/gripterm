import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** How long a card was where, and how often: as it lies on the disk, after a move, and the next day. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-times-')));
const at = (way: string): string => path.join(root, way);
const MINUTE = 60_000;
const ago = (minutes: number): number => Date.now() - minutes * MINUTE;
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;

const open = async (): Promise<void> => {
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  board = new BoardHands(window);
};
beforeAll(async () => {
  mkdirSync(at('work'));
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [
    { name: 'one', at: 'shop/review', is: 'ended', trail: { since: ago(4), last: { stage: 'fixes', since: ago(94), until: ago(4) }, past: [{ stage: 'plan', ms: 40 * MINUTE, times: 1, waited: [{ who: 'PM', ms: 12 * MINUTE }] }, { stage: 'code', ms: 130 * MINUTE, times: 1 }, { stage: 'review', ms: 45 * MINUTE, times: 3 }] } },
    { name: 'two', at: 'shop/code', is: 'closed', trail: { since: ago(300) } },
  ]);
  const shop = JSON.parse(readFileSync(at('data/workflows/shop.json'), 'utf8')) as { stages: { name: string; tooOften?: number }[] };
  for (const stage of shop.stages) if (stage.name === 'Review') stage.tooOften = 4;
  writeFileSync(at('data/workflows/shop.json'), JSON.stringify(shop));
  // None of them is started here. But the program is not to find those of this computer.
  agents = await realAgents(root, [at('work')]);
  await open();
  await window.page.keyboard.press('Alt+a');
  await vi.waitUntil(async () => await board.isOpen(), SOON);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const MARKED = 'g-board [data-card="1"] .again';
/** Where a card stands its time goes on while somebody looks, and a slow computer needs minutes for that. So these are the same. */
const GOES_ON: readonly (readonly [RegExp, string])[] = [[/^Review (?:49|5\d) min/u, 'Review 49 min'], [/^Code 5 h(?: \d+ min)?\*/u, 'Code 5 h*'], [/^Test \d+ s\*/u, 'Test now*']];
/** "Code 2 h 10 min": every stage that has a time now, and below them for whom the person has waited. */
const times = async (): Promise<unknown> => (await window.page.evaluate<readonly (readonly string[])[]>(`[
  [...document.querySelectorAll('g-board .stage.been')].map((one) => one.querySelector('.box > b').textContent + ' ' + one.querySelector('.spent').textContent + (one.classList.contains('now') ? '*' : '')),
  [...document.querySelectorAll('g-board .was')].map((one) => one.closest('[data-stage]').dataset.stage + ' ' + one.closest('[data-name]').dataset.name + ' ' + one.querySelector('b').textContent),
]`)).map((all) => all.map((one) => GOES_ON.reduce((text, [now, then]) => text.replace(now, then), one)));
const ONE = [['Plan 40 min', 'Code 2 h 10 min', 'Review 49 min \u00D74*', 'Fixes 1 h 30 min'], ['plan PM 12 min']];

it('the stages show how long the card was there. It comes for the fourth time, and that is said', async () => {
  await expect.poll(times, SOON).toStrictEqual(ONE);
  expect(await window.page.locator(MARKED).innerText()).toBe('4th time');
  // Also of one that is closed: that goes on waiting for somebody.
  await window.page.locator('g-board [data-card="2"] .title').hover();
  await expect.poll(times, SOON).toStrictEqual([['Code 5 h*'], []]);
  await window.page.locator('g-board h2').hover();
  await expect.poll(times, SOON).toStrictEqual(ONE);
});

it('a move that is taken back has never been, and the log has both in numbers', async () => {
  await board.carry(1, 'shop/test');
  await window.page.locator('g-board h2').hover();
  await expect.poll(times, SOON).toStrictEqual([['Plan 40 min', 'Code 2 h 10 min', 'Review 49 min \u00D74', 'Fixes 1 h 30 min', 'Test now*'], ['plan PM 12 min']]);
  expect(await window.page.locator(MARKED).count()).toBe(0);
  await window.page.keyboard.press('Alt+z');
  await expect.poll(times, SOON).toStrictEqual(ONE);
  const log = readFileSync(at('data/log.txt'), 'utf8');
  expect([log.includes('terminal 1 "one": workflow 1, stage 5, by the person'), log.includes('terminal 1 "one": workflow 1, stage 3, by the person'), /Review|Test|Shop|PM/u.test(log)]).toStrictEqual([true, true, false]);
});

it('the next day all of that is there again', async () => {
  await window.close();
  await window.end();
  await open();
  await vi.waitUntil(async () => await board.isOpen(), SOON);
  await window.page.locator('g-board [data-card="1"] .title').hover();
  await expect.poll(times, SOON).toStrictEqual(ONE);
  expect(await window.page.locator(MARKED).innerText()).toBe('4th time');
});
