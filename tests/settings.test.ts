import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { type Agents, CLAUDE, CODEX, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

const SOON = { timeout: 20_000 };
/** What Claude Code draws from one edge of its terminal to the other, whenever it draws anything. */
const RULE = /\u2500{20,}/gu;
const WORDS = 'alpha bravo charlie delta';

const root = mkdtempSync(path.join(tmpdir(), 'gripterm-settings-'));
const folder = path.join(root, 'work');
const data = path.join(root, 'data');
let agents: Agents;
let window: OpenedWindow;

beforeAll(async () => {
  mkdirSync(folder);
  agents = await realAgents(root, [folder]);
  window = await OpenedWindow.open({ data, folder, env: agents.env });
  for (const [name, { title }] of [['wide', CLAUDE], ['words', CODEX]] as const) {
    await window.newTerminal({ name, agent: title });
    await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON);
  }
  await window.page.keyboard.type(WORDS, { delay: 45 });
  await vi.waitUntil(async () => (await window.screen()).includes(WORDS), SOON);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const sizes = async ({ page }: OpenedWindow): Promise<readonly string[]> => await page.locator('g-settings output').allInnerTexts();

/** Turns both sizes with the buttons a person has, from where they stand to where they are wanted. */
async function choose(terminalText: number, rest: number): Promise<void> {
  const { page } = window;
  await page.keyboard.press('Control+,');
  const [text = 0, all = 0] = (await sizes(window)).map((size) => Number.parseInt(size, 10));
  for (const [name, steps] of [['Terminal text', terminalText - text], ['List and buttons', (rest - all) / 10]] as const) {
    const button = page.getByRole('button', { name: `${name}: ${steps > 0 ? 'larger' : 'smaller'}` });
    for (let step = 0; step < Math.abs(steps); step += 1) await button.click();
  }
  await expect.poll(async () => await sizes(window), SOON).toStrictEqual([`${terminalText} px`, `${rest} %`]);
  await page.keyboard.press('Escape');
}

/** How many signs fit beside each other, by the place there is and the size of a sign. */
const columns = async (): Promise<number> => await window.page.evaluate(`(() => {
  const sign = document.querySelector('.xterm-char-measure-element').getBoundingClientRect().width / 32;
  return Math.floor((document.querySelector('g-screen-view').getBoundingClientRect().width - 14) / sign);
})()`);

/** An agent that comes to the front hears its new size only then, and draws itself anew. Nobody points at a word that is still on its way. */
async function standsStill(): Promise<boolean> {
  const before = await window.screen();
  await new Promise((resolve) => { setTimeout(resolve, 500); });
  return await window.screen() === before && before.replaceAll(/\s+/gu, ' ').includes(WORDS);
}

/** The place of a word on the terminal in front. */
const middleOf = async (word: string): Promise<{ readonly x: number; readonly y: number }> => await window.page.evaluate(`(() => {
  const texts = document.createTreeWalker(document.querySelector('.xterm-rows'), NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const from = texts.currentNode.data.indexOf('${word}');
    if (from < 0) continue;
    const range = document.createRange();
    range.setStart(texts.currentNode, from);
    range.setEnd(texts.currentNode, from + ${word.length});
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  }
  throw new Error('It is not on the screen: ${word}');
})()`);

it.each([[10, 80], [32, 100], [14, 200], [32, 200], [18, 120]])('text %d and the rest %d: the agent fills its place, and the mouse meets the word it points at', async (terminalText, rest) => {
  const { page } = window;
  await choose(terminalText, rest);
  await page.keyboard.press('Alt+1');
  await expect.poll(async () => Math.max(...[...(await window.screen()).matchAll(RULE)].map(([rule]) => rule.length)), SOON).toBe(await columns());

  await page.keyboard.press('Alt+2');
  await expect.poll(standsStill, SOON).toBe(true);
  for (const word of WORDS.split(' ')) {
    await page.evaluate("navigator.clipboard.writeText('nothing yet')");
    const { x, y } = await middleOf(word);
    await page.mouse.dblclick(x, y);
    await page.mouse.click(x, y, { button: 'right' });
    await expect.poll(async () => await page.evaluate('navigator.clipboard.readText()'), SOON).toBe(word);
  }
});

it('no key reaches the agent while the settings are open, wherever Tab leads', async () => {
  const { page } = window;
  await page.keyboard.press('Control+,');
  for (const key of [...Array.from({ length: 6 }, () => 'Shift+Tab'), ...Array.from({ length: 12 }, () => 'Tab')]) {
    await page.keyboard.press(key);
    await page.keyboard.press('q');
  }
  await page.keyboard.press('Escape');
  await page.keyboard.type(' echo', { delay: 45 });
  await expect.poll(async () => (await window.screen()).replaceAll(/\s+/gu, ' '), SOON).toContain(`${WORDS} echo`);
});

it('the numero sign comes from a font that draws it large enough to be read', async () => {
  const { page } = window;
  await page.keyboard.press('Alt+1');
  await page.keyboard.type('\u2116');
  await expect.poll(async () => await window.screen(), SOON).toContain('\u2116');
  const talk = await page.context().newCDPSession(page);
  for (const part of ['DOM.enable', 'CSS.enable', 'DOM.getDocument'] as const) await talk.send(part);
  const { searchId } = await talk.send('DOM.performSearch', { query: "//span[contains(., '\u2116')]" });
  const { nodeIds: [nodeId = 0] } = await talk.send('DOM.getSearchResults', { searchId, fromIndex: 0, toIndex: 1 });
  expect((await talk.send('CSS.getPlatformFontsForNode', { nodeId })).fonts).toMatchObject([{ familyName: 'Consolas' }]);
});

/** What the next start of the program shows and says. */
async function nextStart(): Promise<{ readonly shows: readonly string[]; readonly says: string }> {
  const next = await OpenedWindow.open({ data, folder, env: agents.env });
  try {
    await next.page.keyboard.press('Control+,');
    await next.page.locator('g-settings output').nth(1).waitFor();
    return { shows: await sizes(next), says: next.said };
  } finally {
    await next.end();
  }
}

it('the next window has the same sizes. When their file cannot be read they are the usual ones, and nothing is lost', async () => {
  await choose(18, 120);
  await window.close();
  expect(await nextStart()).toMatchObject({ shows: ['18 px', '120 %'] });

  writeFileSync(path.join(data, 'settings.json'), '{ "terminalText": ');
  expect(await nextStart()).toStrictEqual({ shows: ['14 px', '100 %'], says: expect.stringContaining('The settings could not be read') as string });
  const [aside = ''] = readdirSync(data).filter((name) => name.startsWith('settings.unreadable-'));
  expect(readFileSync(path.join(data, aside), 'utf8')).toBe('{ "terminalText": ');
});
