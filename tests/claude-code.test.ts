import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Model, scriptedAnthropic } from './models/anthropic.ts';
import { claudeEnvironment } from './models/claude-profile.ts';
import { CLAUDE, handsOf } from './real-agents.ts';
import { WatchedList } from './watched-list.ts';
import { OpenedWindow } from './window.ts';

/** Beside the exam, which is the same for every agent: what only Claude Code can ask, and work that goes on when its turn is over. */
const COLOURS = { questions: [{ question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Red', description: 'warm' }, { label: 'Blue', description: 'cold' }] }] };
const SIDE_WORK_MS = 5000;
const SOON_MS = 15_000;
const PLAN_FILE = /[A-Za-z]:[^\s"'`]*plans[\\/][\w-]+\.md/u;

const root = mkdtempSync(path.join(tmpdir(), 'gripterm-claude-'));
const folder = path.join(root, 'work');
const planned = path.join(root, 'planned');
let model: Model;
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
    await pause(700);
    const [, use] = ORDERS.find(([words]) => text.includes(words)) ?? [];
    if (use !== undefined) return { type: 'tool_use', id: `tool_${asked}`, ...use() };
    // It wants to find a plan in the file it has named itself.
    if (results.some((result) => result.text.includes(path.basename(planFile)))) return { type: 'tool_use', id: `tool_${asked}`, name: 'ExitPlanMode', input: {} };
    return { type: 'text', text: 'Fine.' };
  });
  const env = claudeEnvironment({ home: path.join(root, 'claude'), model: model.address, trusted: [folder, planned], settings: { permissions: { defaultMode: 'default' }, tui: 'fullscreen' } });
  window = await OpenedWindow.open({ data: path.join(root, 'data'), folder, env });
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
    await expect.poll(async () => await window.screen(), { timeout: SOON_MS }).toContain('Which colour?');
    await window.page.keyboard.press('Enter');
    expect(await list.when('one', 'idle', SOON_MS)).not.toBeNull();
  });

  it('with a question of somebody it has started, although its own turn is over', async () => {
    await say('one', 'start somebody who asks');
    expect(await list.when('one', 'waiting', SOON_MS)).not.toBeNull();
    await expect.poll(async () => await window.screen(), { timeout: SOON_MS }).toMatch(CLAUDE.question);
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

it('is free when its turn is over and only a command it has left goes on', async () => {
  await say('one', 'leave a server running');
  expect(await list.when('one', 'waiting', SOON_MS)).not.toBeNull();
  await expect.poll(async () => await window.screen(), { timeout: SOON_MS }).toMatch(CLAUDE.question);
  await window.page.keyboard.press('1');
  expect(await list.when('one', 'working', SOON_MS)).not.toBeNull();
  expect(await list.when('one', 'idle', SOON_MS)).not.toBeNull();
  await expect.poll(async () => await window.screen(), { timeout: SOON_MS }).toMatch(/1 (?:bash|shell)/u);
});

it('is still known after it has started itself anew to draw in another way', async () => {
  await say('plans', '/tui default');
  await expect.poll(async () => await window.screen(), { timeout: SOON_MS }).toContain('/tui default');
  await expect.poll(async () => await window.kind('plans'), { timeout: SOON_MS }).toBe('idle');
  await say('plans', 'hello');
  expect(await list.when('plans', 'working', SOON_MS)).not.toBeNull();
  expect(await list.when('plans', 'idle', SOON_MS)).not.toBeNull();
});
