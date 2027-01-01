import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Talk } from './models/anthropic.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, type Call, type RealAgent, handsOf, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** Agents that say at which stage they are, and ask to go on. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-agents-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;

const ORDER = /for (\w+): move to \[([^\]]+)\](?: with \[([^\]]+)\])?(?: then ask)?/gu;
const HEARS = 'Gripterm, not the person: the person lets you go on to the stage you have asked for.';
/** What the model of each terminal was told of the tool, and how many orders it has carried out. */
const told: Record<string, string> = {};
const done: Record<string, number> = {};
/** Whether the last of so many orders is a new one for the model of this terminal. */
function isNew(name: string, orders: number): boolean {
  const before = done[name] ?? 0;
  done[name] = orders;
  return orders !== before;
}
/** A model that calls the tool whenever the person says so, and then says something. */
function script({ whole }: Talk): Call | string | null {
  const orders = [...whole.matchAll(ORDER)];
  const [last, name = '', stage = '', who] = orders.at(-1) ?? [];
  if (last === undefined) return null;
  [told[name] = ''] = /Says at which stage.*?(?:"|$)/u.exec(whole) ?? [];
  if (isNew(name, orders.length)) return { tool: 'move_to_stage', input: { stage, ...(who === undefined ? {} : { waits_for: who }) } };
  return last.endsWith('then ask') ? 'I have said so. Shall I go on?' : 'I have said so.';
}

const open = async (): Promise<void> => {
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  board = new BoardHands(window);
};
beforeAll(async () => {
  mkdirSync(at('work'));
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [{ name: 'two', at: 'shop/plan', is: 'running' }]);
  agents = await realAgents(root, [at('work')], {}, { does: script });
  await open();
  await vi.waitUntil(async () => await window.kind('two') === 'idle', SOON);
  // An agent looks for its tools once, at its start. So it begins at a stage, and has no words to begin with.
  await window.page.keyboard.press('Alt+a');
  await window.page.locator('[aria-label="New terminal at Code"]').click();
  await window.newTerminal({ name: 'one', agent: 'Claude Code' });
  await vi.waitUntil(async () => await window.kind('one') === 'idle', SOON);
  await window.page.keyboard.press('Alt+a');
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const BOTH = [[CLAUDE.title, CLAUDE, 'one'], [CODEX.title, CODEX, 'two']] as const;
const inFront = async (name: string): Promise<void> => { await window.page.locator('g-terminal-list .name').getByText(name, { exact: true }).click(); };
const isAt = async (): Promise<readonly string[]> => await window.page.locator('g-stages [aria-current=step]').allInnerTexts();
const press = async (words: string): Promise<void> => { await window.page.locator('g-stages button').getByText(words, { exact: true }).click(); };
const word = async (name: string): Promise<string> => (await window.says(name)).word;
/** Whether a model has heard this after so many questions. */
const hears = async (words: string, from: number): Promise<void> => { await expect.poll(() => agents.heard().slice(from).some((one) => one.replaceAll('\\', '').includes(words)), SOON).toBe(true); };
/** The person writes to the one in front, and its model says where it is. */
const orders = async (agent: RealAgent, name: string, what: string): Promise<number> => { const from = agents.heard().length; await handsOf(window, agent, name).write(`for ${name}: move to ${what}`); return from; };
/** It is at the stage that asks first, and wants to go on. */
async function wishes(agent: RealAgent, name: string, what = '[PR]'): Promise<number> {
  // Where it stands already a press opens the menu of its card.
  if ((await isAt())[0] !== 'Test') await press('Test');
  await expect.poll(isAt, SOON).toStrictEqual(['Test']);
  const from = await orders(agent, name, what);
  await hears('Not yet: the person wants to look first. End your turn now.', from);
  return agents.heard().length;
}

describe.each(BOTH)('%s', (_title, agent, name) => {
  it('says at which stage it is, without a question of its program. It knows the stages from the tool, and hears them when it names another one', async () => {
    await inFront(name);
    const first = await orders(agent, name, '[review]');
    await hears('This terminal is at "Review" now. The person sees it on the board.', first);
    await expect.poll(isAt, SOON).toStrictEqual(['Review']);
    expect(told[name]).toContain('These are the stages, in their order: Plan, Code, Review, Fixes, Test, PR, Demo, Production. Beside the person take part: PM, QA.');
    await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
    const second = await orders(agent, name, '[Ship it]');
    await hears('here. These are the stages: Plan, Code, Review, Fixes, Test, PR, Demo, Production. Name one of them.', second);
    await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
    await orders(agent, name, '[Test] with [QA]');
    await expect.poll(async () => await word(name), SOON).toBe('waits for QA');
    expect(await isAt()).toStrictEqual(['Test']);
  });

  it('asks to go on, and hears it when the person allows that while its turn goes on', async () => {
    await inFront(name);
    const from = await wishes(agent, name);
    // Its model still thinks of what it has heard.
    await press('ready for PR');
    await press('Allow');
    await expect.poll(isAt, SOON).toStrictEqual(['PR']);
    await hears(HEARS, from);
    await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
  });

  it('hears it also after a question, and with its screen scrolled up', async () => {
    await inFront(name);
    const from = await wishes(agent, name, '[PR] then ask');
    await expect.poll(async () => await word(name), SOON).toBe('ready for PR');
    const terminal = await window.page.locator('g-screen-view').boundingBox();
    await window.page.mouse.move((terminal?.x ?? 0) + 300, (terminal?.y ?? 0) + 200);
    await window.page.mouse.wheel(0, -400);
    await window.page.keyboard.press('Alt+a');
    await window.page.locator(`g-board [data-lane] g-card:has-text("${name}") g-wish .main`).click();
    await hears(HEARS, from);
    await window.page.keyboard.press('Alt+a');
    await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
  });

  it('hears it after a turn that the person has stopped', async () => {
    await inFront(name);
    const from = await wishes(agent, name);
    await window.page.keyboard.press('Escape');
    await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
    await press('ready for PR');
    await press('Allow');
    await hears(HEARS, from);
    await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
  });
});

it('the next time each still asks, or hears what the person has allowed in the evening', async () => {
  for (const [, agent, name] of BOTH) { await inFront(name); await wishes(agent, name); await expect.poll(async () => await word(name), SOON).toBe('ready for PR'); }
  expect(await window.page.title()).toBe('(2) Gripterm');
  // The second one may go on, and has not heard of it when the window closes.
  const from = agents.heard().length;
  await press('ready for PR');
  await window.page.locator('g-stages g-wish .main').click();
  await expect.poll(async () => (await window.page.locator('g-terminal-list .hears').allInnerTexts()).length + agents.heard().slice(from).length, SOON).toBeGreaterThan(0);
  const isHeard = agents.heard().slice(from).some((one) => one.includes(HEARS));
  await window.close();
  await window.end();
  await open();
  await expect.poll(async () => await word('one'), SOON).toBe('ready for PR');
  if (!isHeard) await hears(HEARS, from);
  await expect.poll(async () => await board.isOpen(), SOON).toBe(false);
  await inFront('one');
  await press('ready for PR');
  const next = agents.heard().length;
  await press('Allow');
  await hears(HEARS, next);
  expect(readFileSync(at('data/log.txt'), 'utf8')).not.toMatch(/PR|Not yet|goes on/u);
});
