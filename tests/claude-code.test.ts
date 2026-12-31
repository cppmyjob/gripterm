import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Model, scriptedAnthropic } from './models/anthropic.ts';
import { claudeEnvironment } from './models/claude-profile.ts';
import { PATIENT, SOON, SOON_MS } from './patience.ts';
import { CLAUDE, handsOf } from './real-agents.ts';
import { ON_A_MAC } from './this-system.ts';
import { WatchedList } from './watched-list.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** Beside the exam, which is the same for every agent: what only Claude Code can ask, and work that goes on when its turn is over. */
const COLOURS = { questions: [{ question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Red', description: 'warm' }, { label: 'Blue', description: 'cold' }] }] };
/** A turn that is over sooner passes the list by now and then: of those that lasted 0.7 s one in fifteen was never seen to work, and on a busy computer more than one in three. */
const THINKS_MS = 2000;
const SIDE_WORK_MS = 5000;
/** That a turn is over while a command goes on the list says after two to six seconds: it looks several times before it believes that. The command has to be there still. */
const BUILD_MS = 15_000;
/** Far more than fits on a screen. */
const STORY = Array.from({ length: 80 }, (_, line) => `Line ${line} of a long story.`).join('\n\n');
const PLAN_FILE = /(?:[A-Za-z]:|\/)[^\s"'`]*plans[\\/][\w-]+\.md/u;

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-claude-')));
const folder = path.join(root, 'work');
const planned = path.join(root, 'planned');
const data = path.join(root, 'data');
let model: Model;
let env: Readonly<Record<string, string>> = {};
let window: OpenedWindow;
let list: WatchedList;
let asked = 0;
let planFile = 'no plan yet';

interface Use { readonly name: string; readonly input: Readonly<Record<string, unknown>> }
const somebody = (prompt: string) => (): Use => ({ name: 'Agent', input: { description: 'side work', prompt, subagent_type: 'general-purpose', run_in_background: true } });
/** What the model does when it hears these words. */
const ORDERS: readonly (readonly [string, () => Use])[] = [
  ['ask with choices', () => ({ name: 'AskUserQuestion', input: COLOURS })],
  ['show the plan', () => ({ name: 'Write', input: { file_path: planFile, content: '# A plan\n\n1. Nothing\n' } })],
  ['write a file beside', () => ({ name: 'Write', input: { file_path: path.join(folder, `beside-${asked}.txt`), content: 'x' } })],
  ['start something beside', somebody('do the side work')],
  ['start somebody who asks', somebody('write a file beside')],
  ['build it', () => ({ name: 'Bash', input: { command: `node -e "setTimeout(() => {}, ${BUILD_MS})"`, description: 'a build', run_in_background: true } })],
  ['leave a server running', () => ({ name: 'Bash', input: { command: 'node -e "setInterval(() => {}, 1000)"', description: 'a server', run_in_background: true } })],
];

const pause = async (ms: number): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, ms); }); };

beforeAll(async () => {
  mkdirSync(folder);
  mkdirSync(path.join(planned, '.claude'), { recursive: true });
  writeFileSync(path.join(planned, '.claude/settings.json'), JSON.stringify({ permissions: { defaultMode: 'plan' } }));
  model = await scriptedAnthropic(async ({ text, results }) => {
    asked += 1;
    planFile = PLAN_FILE.exec(text)?.[0] ?? planFile;
    if (text.includes('do the side work')) await pause(SIDE_WORK_MS);
    await pause(THINKS_MS);
    const [, use] = ORDERS.find(([words]) => text.includes(words)) ?? [];
    if (use !== undefined) return { type: 'tool_use', id: `tool_${asked}`, ...use() };
    // It wants to find a plan in the file it has named itself.
    if (results.some((result) => result.text.includes(path.basename(planFile)))) return { type: 'tool_use', id: `tool_${asked}`, name: 'ExitPlanMode', input: {} };
    return { type: 'text', text: text.includes('tell a long story') ? STORY : 'Fine.' };
  });
  env = claudeEnvironment({ home: path.join(root, 'claude'), model: model.address, trusted: [folder, planned], settings: { permissions: { defaultMode: 'default' }, tui: 'fullscreen' } });
  window = await OpenedWindow.open({ data, folder, env });
  list = await WatchedList.of(window);
  await window.newTerminal({ name: 'one', agent: CLAUDE.title });
  await window.newTerminal({ name: 'plans', agent: CLAUDE.title, folder: planned });
  for (const name of ['one', 'plans']) await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON_MS);
});
afterAll(async () => {
  await window.end();
  model.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

async function say(name: string, text: string): Promise<void> {
  await window.page.getByText(name, { exact: true }).first().click();
  await list.forget();
  await handsOf(window, CLAUDE, name).write(text);
}

describe('it waits for the person', () => {
  it('with a question that has choices, until it is answered', async () => {
    await say('one', 'ask with choices');
    expect(await list.when('one', 'waiting', SOON_MS)).not.toBeNull();
    await expect.poll(async () => await window.screen(), SOON).toContain('Which colour?');
    await window.page.keyboard.press('Enter');
    expect(await list.when('one', 'idle', SOON_MS)).not.toBeNull();
  });

  it('with a question of somebody it has started, although its own turn is over', async () => {
    await say('one', 'start somebody who asks');
    expect(await list.when('one', 'waiting', SOON_MS)).not.toBeNull();
    await expect.poll(async () => await window.screen(), SOON).toMatch(CLAUDE.question);
    await window.page.keyboard.press('1');
    expect(await list.when('one', 'idle', SOON_MS)).not.toBeNull();
  });

  it('with a plan to be approved', async () => {
    await say('plans', 'show the plan');
    expect(await list.when('plans', 'waiting', SOON_MS)).not.toBeNull();
  });
});

it('works as long as somebody it has started works, although its own turn is over', async () => {
  await say('one', 'start something beside');
  expect(await list.when('one', 'working', SOON_MS)).not.toBeNull();
  const began = Date.now();
  const free = await list.when('one', 'idle', SIDE_WORK_MS + SOON_MS);
  expect((free ?? 0) - began).toBeGreaterThan(SIDE_WORK_MS - 1000);
});

describe('its turn is over and a command it has started is not', () => {
  const start = async (words: string): Promise<void> => {
    await say('one', words);
    expect(await list.when('one', 'waiting', SOON_MS)).not.toBeNull();
    await expect.poll(async () => await window.screen(), SOON).toMatch(CLAUDE.question);
    await window.page.keyboard.press('1');
    expect(await list.when('one', 'working', SOON_MS)).not.toBeNull();
  };

  it('the list says so, and when a build has ended the agent goes on by itself', async () => {
    await start('build it');
    const left = await list.when('one', 'background', SOON_MS) ?? 0;
    expect(left).toBeGreaterThan(0);
    await expect.poll(async () => await window.screen(), SOON).toMatch(/1 (?:bash|shell)/u);
    expect(await list.when('one', 'working', BUILD_MS + SOON_MS)).toBeGreaterThan(left);
    expect(await list.when('one', 'idle', SOON_MS)).not.toBeNull();
  });

  it('a server runs on and on, and as long as it does the list says that the agent works', async () => {
    await start('leave a server running');
    expect(await list.when('one', 'background', SOON_MS)).not.toBeNull();
    await pause(SIDE_WORK_MS);
    expect([await window.kind('one'), (await window.says('one')).word]).toStrictEqual(['background', 'working']);
  });
});

it('is still known after it has started itself anew to draw in another way', async () => {
  await window.page.getByText('plans', { exact: true }).first().click();
  // It still asks about its plan, and would take the command for an answer.
  await window.page.keyboard.press('Escape');
  await expect.poll(async () => await window.kind('plans'), SOON).toBe('idle');
  // In full screen it listens to the mouse.
  const full = window.page.locator('.xterm.enable-mouse-events');
  expect(await full.count()).toBe(1);
  await say('plans', '/tui default');
  await expect.poll(async () => await full.count(), SOON).toBe(0);
  await expect.poll(async () => await window.kind('plans'), SOON).toBe('idle');
  await say('plans', 'hello');
  expect(await list.when('plans', 'working', SOON_MS)).not.toBeNull();
  expect(await list.when('plans', 'idle', SOON_MS)).not.toBeNull();
});

it('is found where it was scrolled to when the person comes back. It draws line after line now, so there is something to scroll', async () => {
  await say('plans', 'tell a long story');
  await expect.poll(async () => await window.screen(), SOON).toContain('Line 79 of');
  await expect.poll(async () => await window.kind('plans'), SOON).toBe('idle');
  await window.page.keyboard.press('Shift+PageUp');
  await expect.poll(async () => await window.screen(), SOON).not.toContain('Line 79 of');
  const seen = await window.screen();
  await window.page.keyboard.press('Alt+1');
  await expect.poll(async () => await window.screen(), SOON).not.toBe(seen);
  await window.page.keyboard.press('Alt+2');
  await expect.poll(async () => await window.screen(), SOON).toBe(seen);
});

it('has the name in the list that the person gives the conversation, also in the middle of a turn', async () => {
  const names = async (): Promise<readonly string[]> => await window.names();
  await say('one', '/rename delivery');
  await expect.poll(names, SOON).toContain('delivery');
  await say('delivery', 'do the side work');
  await vi.waitUntil(async () => await window.kind('delivery') === 'working', SOON_MS);
  await handsOf(window, CLAUDE, 'delivery').write('/rename one');
  await expect.poll(names, SOON).toContain('one');
  expect(await window.kind('one')).toBe('working');
  // The server of another test may still run, so it is not free when its turn is over.
  await expect.poll(async () => await window.kind('one'), SOON).not.toBe('working');
});

async function answersThatItMoves(): Promise<void> {
  // The first of the two answers is to stay.
  await expect.poll(async () => await window.screen(), SOON).toContain('Yes, move here');
  await window.page.keyboard.press('ArrowDown');
  await expect.poll(async () => await window.screen(), SOON).toMatch(/\u276F Yes, move here/u);
  // Nobody has read a question they answer at once, and the program does not take such an answer.
  await pause(1000);
  await window.page.keyboard.press('Enter');
  await expect.poll(async () => await window.screen(), SOON).not.toContain('Yes, move here');
}

it('goes on in the folder the person has moved it to, also after the next start', async () => {
  const where = async ({ page }: OpenedWindow): Promise<string> => await page.locator('g-terminal-head').innerText();
  await say('one', `/cd ${planned}`);
  // On a Mac it goes there without a question.
  if (!ON_A_MAC) await answersThatItMoves();
  // Nothing more is said to it: the window may be closed right after the move. The agent writes the path in another form than Windows does for a test.
  const moved = path.join(path.basename(root), 'planned');
  await expect.poll(async () => await where(window), SOON).toContain(moved);
  await window.close();
  const next = await OpenedWindow.open({ data, folder, env });
  try {
    await expect.poll(async () => await next.kind('one'), SOON).toBe('idle');
    expect(await where(next)).toContain(moved);
    // The rules of that folder say so, and those of the old one do not.
    await expect.poll(async () => await next.screen(), SOON).toContain('plan mode');
  } finally {
    await next.end();
  }
});
