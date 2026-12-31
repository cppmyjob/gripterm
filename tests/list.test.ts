import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON, SOON_MS } from './patience.ts';
import { goneAfter, startedBy } from './processes.ts';
import { type Agents, CLAUDE, CODEX, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-list-')));
const folder = path.join(root, 'work');
let agents: Agents;
let window: OpenedWindow;

beforeAll(async () => {
  mkdirSync(folder);
  agents = await realAgents(root, [folder]);
  // As from a console inside an editor: Windows marks it, and the browser must not see the mark.
  window = await OpenedWindow.open({ data: path.join(root, 'data'), folder, env: { ...agents.env, __COMPAT_LAYER: 'DetectorsAppHealth' } });
  for (const name of ['one', 'two']) {
    await window.newTerminal({ name, agent: CODEX.title });
    await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON);
  }
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

it('a program that is killed takes its agents and its window with it, and the next one finds the same list', async () => {
  const data = path.join(root, 'other');
  const killed = await OpenedWindow.open({ data, folder, env: agents.env });
  await killed.newTerminal({ name: 'left alone', agent: CODEX.title });
  await expect.poll(async () => await killed.kind('left alone'), SOON).toBe('idle');
  const started = await startedBy(killed.pid);
  const since = Date.now();
  process.kill(killed.pid);
  expect(await goneAfter(started, since, SOON_MS)).not.toBeNull();
  await expect.poll(async () => await killed.isThere(), SOON).toBe(false);
  await killed.end();

  const next = await OpenedWindow.open({ data, folder, env: agents.env });
  await expect.poll(async () => await next.kind('left alone'), SOON).toBe('idle');
  expect(await next.close()).toStrictEqual({ asked: false, code: 0 });
});

it.each([[CLAUDE, ['ArrowDown', 'Enter']], [CODEX, ['Enter']]] as const)('a question before the start is seen, and so is the answer: %o', async (agent, yes) => {
  const strange = path.join(root, `strange-${agent.title.length}`);
  mkdirSync(strange);
  await window.newTerminal({ name: agent.title.slice(0, 3), agent: agent.title, folder: strange });
  await expect.poll(async () => await window.kind(agent.title.slice(0, 3)), SOON).toBe('waiting');
  await expect.poll(async () => await window.screen(), SOON).toMatch(/trust/iu);
  for (const key of yes) {
    await window.page.keyboard.press(key);
    await new Promise((resolve) => { setTimeout(resolve, 300); });
  }
  await expect.poll(async () => await window.kind(agent.title.slice(0, 3)), SOON).toBe('idle');
  await window.page.keyboard.press('Alt+x');
  await expect.poll(async () => await window.names(), SOON).toStrictEqual(['one', 'two']);
});

describe('the list in the real window, with a real agent', () => {
  it('the browser keeps out of what is typed: it does not offer to write it', async () => {
    expect(await window.page.evaluate("document.querySelector('.xterm-helper-textarea').writingSuggestions")).toBe('false');
  });

  it('one that is not in front asks: the count and the title say so, and Alt+J leads there', async () => {
    await handsOf(window, CODEX, 'two').say('ask');
    await window.page.keyboard.press('Alt+1');
    const count = window.page.locator('header .waiting');
    await expect.poll(async () => await count.allInnerTexts(), SOON).toMatchObject([expect.stringContaining('1 waits for you')]);
    expect(await window.page.title()).toBe('(1) Gripterm');
    await window.page.keyboard.press('Alt+j');
    await expect.poll(async () => await window.page.locator('h1').innerText(), SOON).toBe('two');
    await handsOf(window, CODEX, 'two').refuse();
    await expect.poll(async () => await count.count(), SOON).toBe(0);
    expect(await window.page.title()).toBe('Gripterm');
  });

  it('a terminal is dragged above another one, and a key brings it back', async () => {
    const { page } = window;
    const boxOf = async (name: string): Promise<{ readonly x: number; readonly y: number; readonly height: number }> => await page.locator('g-terminal-list li', { has: page.getByText(name, { exact: true }) }).boundingBox() ?? { x: 0, y: 0, height: 0 };
    const [from, to] = [await boxOf('two'), await boxOf('one')];
    await page.mouse.move(from.x + 99, from.y + from.height / 2);
    await page.mouse.down();
    // The first move over a row only says that it is entered.
    for (const x of [99, 100, 101]) await page.mouse.move(to.x + x, to.y + 4);
    await page.mouse.up();
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['two', 'one']);
    // The next words are for the terminal in front, and not for nobody.
    await page.keyboard.type('go on', { delay: 45 });
    await expect.poll(async () => await window.screen(), SOON).toContain('go on');
    for (let sign = 0; sign < 5; sign += 1) await page.keyboard.press('Backspace');
    await page.keyboard.press('Alt+1');
    await page.keyboard.press('Alt+PageDown');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['one', 'two']);
  });

  it('a name is changed in its place, and typing goes on in the terminal', async () => {
    await window.page.keyboard.press('Alt+e');
    await window.page.keyboard.type('sales report');
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['one', 'sales report']);
    await window.page.keyboard.type('hello', { delay: 45 });
    await expect.poll(async () => await window.screen(), SOON).toContain('hello');
  });

  it('the right button pastes what was copied and copies what is marked, and the browser asks nothing', async () => {
    const { page } = window;
    const pressRight = async (): Promise<void> => { await page.locator('.xterm-screen').click({ button: 'right' }); };
    // The clipboard of this page is a pretended one, so the browser is asked whether it would let the page read the real one.
    expect(await page.evaluate("navigator.permissions.query({ name: 'clipboard-read' }).then(({ state }) => state)")).toBe('granted');
    await page.evaluate("navigator.clipboard.writeText('made-up-words')");
    await pressRight();
    await expect.poll(async () => await window.screen(), SOON).toContain('made-up-words');
    await page.evaluate("navigator.clipboard.writeText('something else')");
    const word = await page.getByText('made-up-words').boundingBox() ?? { x: 0, y: 0, width: 0, height: 0 };
    await page.mouse.dblclick(word.x + word.width - 10, word.y + word.height / 2);
    await pressRight();
    await expect.poll(async () => await page.evaluate('navigator.clipboard.readText()'), SOON).toContain('made-up-words');
  });

  it('every sign reaches the agent, typed and pasted, also one that is on no key of the keyboard', async () => {
    const { page } = window;
    await page.keyboard.type(' \u2116 \u2014 \u20AC5 \u{1F642}', { delay: 45 });
    await expect.poll(async () => await window.screen(), SOON).toContain(' \u2116 \u2014 \u20AC5 \u{1F642}');
    await page.evaluate("navigator.clipboard.writeText('\u00ABone\u00BB \u2026 \u2116 2')");
    await page.locator('.xterm-screen').click({ button: 'right' });
    await expect.poll(async () => await window.screen(), SOON).toContain('\u00ABone\u00BB \u2026 \u2116 2');
  });

  it('one that is free is closed with a press, and comes back as it was: with what was written and not sent', async () => {
    const { page } = window;
    const written = '\u00ABone\u00BB \u2026 \u2116 2';
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['one']);
    await page.keyboard.press('Alt+z');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['one', 'sales report']);
    await expect.poll(async () => await page.locator('h1').innerText(), SOON).toBe('sales report');
    await expect.poll(async () => await window.screen(), SOON).toContain(written);
    await page.keyboard.type('!');
    await expect.poll(async () => await window.screen(), SOON).toContain(`${written}!`);
    expect(await window.kind('sales report')).toBe('idle');
  });

  it('one whose agent is busy is asked about below the button, and "Keep it" keeps it', async () => {
    const { page } = window;
    const question = page.getByRole('alertdialog');
    await handsOf(window, CODEX, 'two').say('think');
    await expect.poll(async () => await window.kind('sales report'), SOON).toBe('working');
    const button = page.getByRole('button', { name: 'Close', exact: true });
    await button.click();
    const [box, asked] = [await button.boundingBox(), await question.getByRole('button', { name: 'Close it' }).boundingBox()];
    // The mouse goes down a little, and not through the whole window.
    expect([Math.abs((asked?.x ?? 0) - (box?.x ?? 0)) < 150, (asked?.y ?? 0) - (box?.y ?? 0) < 150]).toStrictEqual([true, true]);
    await page.waitForTimeout(500);
    await question.getByRole('button', { name: 'Keep it' }).click();
    expect(await window.names()).toStrictEqual(['one', 'sales report']);
    await page.keyboard.press('Alt+x');
    await expect.poll(async () => await question.innerText(), SOON).toContain('Close “sales report”?');
    await page.keyboard.press('Enter');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['one']);
  });

  it.each([[CLAUDE.title, CLAUDE], [CODEX.title, CODEX]] as const)('what somebody has begun to write to %s is not lost: closing the window asks, and from another terminal the header leads there', async (kind, agent) => {
    const { page } = window;
    const name = `a letter to ${kind}`;
    const goThere = async (): Promise<void> => { await page.locator('g-terminal-list li button', { hasText: name }).click(); };
    const unsent = page.locator('header .unsent');
    const title = page.locator('h1');
    await window.newTerminal({ name, agent: agent.title });
    await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
    // Its line is empty again, and shows a hint of its own. That is nobody's message.
    await page.keyboard.type('x');
    await expect.poll(async () => await window.screen(), SOON).toMatch(/[\u276F\u203A]\s?x/u);
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(1500);
    await page.keyboard.press('Alt+1');
    // On a busy computer the agent takes its time to draw its line without the letter.
    await expect.poll(async () => await unsent.count(), SOON).toBe(0);
    await goThere();
    await page.keyboard.type('fix the cart', { delay: 45 });
    await page.keyboard.press('Alt+1');
    await expect.poll(async () => await unsent.allInnerTexts(), SOON).toStrictEqual(['1 message not sent']);
    expect(await window.close(false)).toStrictEqual({ asked: true, code: null });
    await unsent.click();
    await expect.poll(async () => await title.innerText(), SOON).toBe(name);
    await expect.poll(async () => await window.screen(), SOON).toContain('fix the cart');
    expect(await unsent.count()).toBe(0);
    for (let sign = 0; sign < 12; sign += 1) await page.keyboard.press('Backspace');
    await page.keyboard.press('Alt+1');
    await expect.poll(async () => await unsent.count(), SOON).toBe(0);
    await goThere();
    await page.keyboard.press('Alt+x');
    await expect.poll(async () => await window.names(), SOON).not.toContain(name);
  });

  it('one that has ended says so and is closed without a question', async () => {
    await handsOf(window, CODEX, 'one').write('/quit');
    await expect.poll(async () => await window.kind('one'), SOON).toBe('stopped');
    await window.page.keyboard.press('Alt+x');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual([]);
    expect(await window.close()).toStrictEqual({ asked: false, code: 0 });
  });
});
