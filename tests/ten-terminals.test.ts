import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sitTheExam } from './exam.ts';
import { PATIENT, SOON, SOON_MS } from './patience.ts';
import { goneAfter, startedBy } from './processes.ts';
import { type Agents, CLAUDE, CODEX, type RealAgent, answerFor, handsOf, realAgents } from './real-agents.ts';
import { ON_A_MAC } from './this-system.ts';
import { WatchedList } from './watched-list.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** As a person with a full day has it: ten at once, half of them of each kind, every one in a folder of its own. */
const TEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** The Macs of GitHub are too slow for ten. There it is one of each kind, and what counts is that nobody is left. */
const NAMES = ON_A_MAC ? TEN.slice(0, 2) : TEN;
/** One that still works when both exams are over. */
const BUSY = (ON_A_MAC ? NAMES[0] : NAMES.at(-1)) ?? '';
const agentOf = (place: number): RealAgent => (place % 2 === 0 ? CLAUDE : CODEX);
const KEYS = NAMES.map((_name, place) => `Alt+${(place + 1) % 10}`);

/**
 * What is promised is judged in a run of its own: beside other checks everything is slow.
 * Nothing else may run then. Build the program first (pnpm build), set GRIPTERM_JUDGE_TIME to 1, and:
 *
 *   node node_modules/vitest/vitest.mjs run --config harness/whole.config.ts tests/ten-terminals.test.ts
 */
const JUDGED = process.env.GRIPTERM_JUDGE_TIME === '1';
const SHOWN_WITHIN_MS = JUDGED ? 1000 : SOON_MS;
/** The system lets every program say goodbye for so long. */
const GONE_WITHIN_MS = JUDGED ? 5000 : SOON_MS;

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-ten-')));
const folders = NAMES.map((name) => path.join(root, name));
const where = { data: path.join(root, 'data'), folder: root };
let agents: Agents;
let window: OpenedWindow;
let list: WatchedList;

beforeAll(async () => {
  for (const folder of folders) mkdirSync(folder);
  // As the owner of this program has it.
  agents = await realAgents(root, folders, { tui: 'fullscreen' });
  window = await OpenedWindow.open({ ...where, env: agents.env });
  list = await WatchedList.of(window);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

async function kinds(): Promise<readonly (string | null)[]> {
  return await Promise.all(NAMES.map(async (name) => await window.kind(name)));
}
const EVERYONE_IS_FREE = NAMES.map(() => 'idle');

async function goTo(place: number): Promise<string> {
  await window.page.keyboard.press(KEYS[place] ?? '');
  return NAMES[place] ?? '';
}

/** Everybody but one is at work, and that one is free. */
async function onlyOneIsFree(free: number): Promise<void> {
  for (const [place, name] of NAMES.entries()) {
    if (place === free || await window.kind(name) === 'working') continue;
    await goTo(place);
    await handsOf(window, agentOf(place), name).say('think');
  }
  const name = await goTo(free);
  if (await window.kind(name) === 'working') await handsOf(window, agentOf(free), name).interrupt();
  await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
}

describe('ten terminals at once', () => {
  it('all start, and each gets its own answer', async () => {
    for (const [place, name] of NAMES.entries()) await window.newTerminal({ name, agent: agentOf(place).title, folder: folders[place] ?? root });
    await expect.poll(kinds, { timeout: 2 * SOON_MS }).toStrictEqual(EVERYONE_IS_FREE);
    for (const [place, name] of NAMES.entries()) {
      await goTo(place);
      await handsOf(window, agentOf(place), name).say('answer');
    }
    await expect.poll(kinds, { timeout: 2 * SOON_MS }).toStrictEqual(EVERYONE_IS_FREE);
  });

  it('a key or a click brings each of them to the front, with its own words on it', async () => {
    for (const [place, name] of NAMES.entries()) {
      await goTo(place);
      await expect.poll(async () => await window.screen(), SOON).toContain(answerFor(name));
    }
    for (const name of NAMES.toReversed()) {
      await window.page.getByText(name, { exact: true }).first().click();
      await expect.poll(async () => await window.screen(), SOON).toContain(answerFor(name));
    }
  });

  it.each([['Claude Code', 0], ['Codex', 1]])('%s passes the exam while the other nine work, and the list is never late', async (who, place) => {
    await onlyOneIsFree(place);
    const late: string[] = [];
    for await (const { what, tookMs } of sitTheExam({ window, list, agents }, agentOf(place), NAMES[place] ?? '')) {
      const mark = `${who}, ${what}: ${tookMs.join(' and ')} ms`;
      process.stdout.write(`${mark}\n`);
      // On a slow Mac a short state may pass between two looks. That it is seen at all another test makes sure of.
      if (tookMs.some((took) => (took === null ? !ON_A_MAC : took > SHOWN_WITHIN_MS))) late.push(mark);
    }
    expect(late).toStrictEqual([]);
  });
});

describe('the window is closed', () => {
  it('in the middle of something: it asks first, and a person can stay', async () => {
    expect(await window.close(false)).toStrictEqual({ asked: true, code: null });
    expect(await window.kind(BUSY)).toBe('working');
  });

  it('and with it every agent ends', async () => {
    const started = await startedBy(window.pid);
    expect(started.length).toBeGreaterThan(NAMES.length);
    expect(await window.close()).toStrictEqual({ asked: true, code: 0 });
    const tookMs = await goneAfter(started, window.closedAt, GONE_WITHIN_MS * 2);
    process.stdout.write(`${started.length} processes were gone after ${tookMs} ms\n`);
    expect(tookMs ?? Infinity).toBeLessThan(GONE_WITHIN_MS);
  });

  it('the next time all ten are there, in the same order, and know what was said', async () => {
    window = await OpenedWindow.open({ ...where, env: agents.env });
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(NAMES);
    await expect.poll(kinds, { timeout: 2 * SOON_MS }).toStrictEqual(EVERYONE_IS_FREE);
    for (const [place, name] of NAMES.entries()) {
      await goTo(place);
      await expect.poll(async () => await window.screen(), SOON).toContain(answerFor(name));
    }
    expect(await window.close()).toStrictEqual({ asked: false, code: 0 });
  });
});
