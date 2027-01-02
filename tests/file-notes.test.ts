import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { hears } from './hearing.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** What the person notes in a file goes to both real agents, word for word. The plan has letters of another alphabet and signs that mean something to a console. */
const PLAN = ['# Coupons', '', 'The price comes from the browser, "as it is".', 'The server writes it down.', '', '## Later', '', '- We will do this later: `price * 2`', '- \u0426\u0435\u043D\u0430 \u0441\u043E\t\u0441\u043A\u0438\u0434\u043A\u043E\u0439', ''];
/** An agent that gets a paste key by key takes this for something that is typed, and a new row behind it for the end of a message. */
const LOOK = '\u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0438.';
const WHY = '\u041F\u043E\u0447\u0435\u043C\u0443? Ask $USER & <the server>.';
/** So far behind the words nobody presses on them. */
const BESIDE = 40;
/** As long as one message may be. */
const MOST_SIGNS = 8000;
/** The page has looked at the file in front by then. */
const LOOKS_AGAIN_MS = 2600;

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-notes-')));
const at = (way: string): string => path.join(root, ...way.split('/'));
const inPlan = (lines: readonly string[]): void => { writeFileSync(at('work/docs/plan.md'), lines.join('\n')); };
let agents: Agents;
let window: OpenedWindow;
const open = async (): Promise<void> => {
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
};

beforeAll(async () => {
  mkdirSync(at('work/docs'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: at('work'), windowsHide: true });
  inPlan(PLAN);
  agents = await realAgents(root, [at('work')]);
  await open();
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

/** Marks these words in the file with the mouse, from the first sign to the last. */
async function mark(words: string, part: string): Promise<void> {
  await window.page.locator(part).first().waitFor(SOON);
  const { from, to, y } = await window.page.evaluate<{ readonly from: number; readonly to: number; readonly y: number }>(`(() => {
    const texts = document.createTreeWalker(document.querySelector(${JSON.stringify(part)}), NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const at = texts.currentNode.data.indexOf(${JSON.stringify(words)});
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(texts.currentNode, at);
      range.setEnd(texts.currentNode, at + ${words.length});
      const { left, right, top, height } = range.getBoundingClientRect();
      return { from: left, to: right, y: top + height / 2 };
    }
    throw new Error('It is not there: ' + ${JSON.stringify(words)});
  })()`);
  const { mouse } = window.page;
  // What was marked before may be these very words, and would be carried away.
  await mouse.click(to + BESIDE, y);
  await mouse.move(from + 1, y);
  await mouse.down();
  await mouse.move((from + to) / 2, y);
  await mouse.move(to, y);
  await mouse.up();
}
const noted = async (): Promise<readonly string[]> => await window.page.locator('g-file-view .noted').allInnerTexts();
/** The box beside the place has the keyboard, and so has the text again when it is written. */
async function say(words: string): Promise<void> {
  await window.page.locator('g-remark-box textarea').fill(words);
  await window.page.keyboard.press('Enter');
  await window.page.locator('g-remark-box').waitFor({ state: 'detached', ...SOON });
}
async function openPlan(): Promise<void> {
  await window.page.locator('g-recent-files .name', { hasText: 'plan.md' }).first().click(SOON);
  await window.page.getByRole('button', { name: 'Read', exact: true }).click(SOON);
  await window.page.locator('g-document h1').waitFor(SOON);
}
const becomes = async (name: string, kind: string): Promise<void> => { await expect.poll(async () => await window.kind(name), SOON).toBe(kind); };

describe.each([[CLAUDE.title, CLAUDE, 'one'], [CODEX.title, CODEX, 'two']] as const)('what the person notes in a file reaches %s', (_title, agent, name) => {
  it('as one message, word for word, with what they say about the whole of it', async () => {
    const { page } = window;
    await window.newTerminal({ name, agent: agent.title });
    await becomes(name, 'idle');
    if (await page.locator('g-files').count() === 0) await page.keyboard.press('Alt+f');
    await openPlan();
    await mark('comes from the browser', 'g-document');
    await page.locator('g-noting button', { hasText: 'Note' }).click(SOON);
    await say(WHY);
    await mark('later', 'g-document li');
    await page.keyboard.press('Alt+c');
    await say('When?');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await mark('\u0441\u043E\t\u0441\u043A\u0438\u0434\u043A\u043E\u0439', 'g-editor .cm-content');
    await page.keyboard.press('Alt+c');
    await say(`order:answer for:${name} message:1`);
    await expect.poll(noted, SOON).toStrictEqual(['3 notes, not sent yet']);
    const before = agents.heard().length;
    await page.locator('g-reply input').fill(LOOK);
    await page.keyboard.press('Enter');
    await hears({ agents, window, name }, [
      LOOK, '', 'Notes on docs/plan.md, 3 places. Find each one and do what it says.', '',
      '1. Lines 3-4:', '> comes from the browser', WHY, '', '2. Line 8:', '> later', 'When?', '', '3. Line 9:', '> \u0441\u043E    \u0441\u043A\u0438\u0434\u043A\u043E\u0439', `order:answer for:${name} message:1`,
    ].join('\n'), before);
    await expect.poll(noted, SOON).toStrictEqual([]);
    expect([readdirSync(at('data/remarks')), agents.heard().length]).toStrictEqual([[], before + 1]);
    await becomes(name, 'idle');
  });

  it('also when that is as long as it may be, and when it has to wait for the end of a turn. What the agent has changed meanwhile is called that', async () => {
    const { page } = window;
    await page.getByRole('button', { name: 'Read', exact: true }).click();
    await mark('later', 'g-document li');
    await page.keyboard.press('Alt+c');
    await say('x');
    await mark('The server writes it down', 'g-document p');
    await page.keyboard.press('Alt+c');
    await say('Who?');
    // The agent works, and writes into the file.
    const goesOn = agents.holds();
    const begun = agents.heard().length;
    await page.keyboard.press('Alt+f');
    await handsOf(window, agent, name).write(`order:answer for:${name} message:2`);
    await becomes(name, 'working');
    await hears({ agents, window, name }, 'message:2', begun);
    inPlan(['New.', '', ...PLAN.slice(0, 3), 'The server asks again.', ...PLAN.slice(4)]);
    await page.keyboard.press('Alt+f');
    await expect.poll(async () => [await page.locator('g-document .remark-no').allInnerTexts(), await page.locator('g-document .remark-no.changed').allInnerTexts()], SOON).toStrictEqual([['1', '2'], ['1']]);
    const message = (words: string): string => ['Notes on docs/plan.md, 2 places. Find each one and do what it says.', '', '1. This place has changed since. It was lines 3-4:', '> The server writes it down', 'Who?', '', '2. Line 10:', '> later', words].join('\n');
    const longest = 'word '.repeat(MOST_SIGNS).slice(0, MOST_SIGNS - message('').length - 1);
    await page.locator('g-document .remark-no').nth(1).click();
    await page.locator('g-remark-box button', { hasText: 'Change' }).click();
    // The page looks at the file every two seconds. What somebody has begun to write here stays all the same.
    await page.locator('g-remark-box textarea').fill('begun');
    await page.waitForTimeout(LOOKS_AGAIN_MS);
    expect(await page.locator('g-remark-box textarea').inputValue()).toBe('begun');
    await say(`${longest}.`);
    const before = agents.heard().length;
    await page.locator('g-reply button[type=submit]').click();
    await expect.poll(noted, SOON).toStrictEqual(['2 notes, on the way to the agent']);
    await expect.poll(async () => await page.locator('g-reply [role=status]').allInnerTexts(), SOON).toStrictEqual(['It hears this when its turn is over.']);
    expect(agents.heard()).toHaveLength(before);
    goesOn();
    await hears({ agents, window, name }, message(`${longest}.`), before);
    await expect.poll(noted, SOON).toStrictEqual([]);
    await becomes(name, 'idle');
    inPlan(PLAN);
  });
});

it('the window does not close over notes that nobody has sent, and the next time they are there', async () => {
  await expect.poll(async () => await window.page.locator('g-document h1').allInnerTexts(), SOON).toStrictEqual(['Coupons']);
  await mark('comes from the browser', 'g-document');
  await window.page.keyboard.press('Alt+c');
  await say('Why?');
  await expect.poll(() => readdirSync(at('data/remarks')).length, SOON).toBe(1);
  expect(await window.close()).toMatchObject({ asked: true, code: 0 });
  await window.end();
  await open();
  const { page } = window;
  await page.locator('header .unsent').click(SOON);
  await expect.poll(noted, SOON).toStrictEqual(['1 note, not sent yet']);
  expect(await page.locator('g-remark-box').count()).toBe(0);
});
