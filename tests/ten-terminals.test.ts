import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sitTheExam } from './exam.ts';
import { goneAfter, startedBy } from './processes.ts';
import { type Agents, CLAUDE, CODEX, type RealAgent, answerFor, handsOf, realAgents } from './real-agents.ts';
import { WatchedList } from './watched-list.ts';
import { OpenedWindow } from './window.ts';

/** As a person with a full day has it: ten at once, half of them of each kind, every one in a folder of its own. */
const NAMES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const agentOf = (place: number): RealAgent => (place % 2 === 0 ? CLAUDE : CODEX);
const KEYS = NAMES.map((_name, place) => `Alt+${(place + 1) % 10}`);

/** What is promised is judged in a run of its own: beside other checks everything is slow. */
const JUDGED = process.env.GRIPTERM_JUDGE_TIME === '1';
const SHOWN_WITHIN_MS = JUDGED ? 1000 : 15_000;
/** The system lets every program say goodbye for so long. */
const GONE_WITHIN_MS = JUDGED ? 5000 : 30_000;

const root = mkdtempSync(path.join(tmpdir(), 'gripterm-ten-'));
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
  await expect.poll(async () => await window.kind(name), { timeout: 10_000 }).toBe('idle');
}

describe('ten terminals at once', () => {
  it('all start, and each gets its own answer', async () => {
    for (const [place, name] of NAMES.entries()) await window.newTerminal({ name, agent: agentOf(place).title, folder: folders[place] ?? root });
    await expect.poll(kinds, { timeout: 60_000 }).toStrictEqual(EVERYONE_IS_FREE);
    for (const [place, name] of NAMES.entries()) {
      await goTo(place);
      await handsOf(window, agentOf(place), name).say('answer');
    }
    await expect.poll(kinds, { timeout: 60_000 }).toStrictEqual(EVERYONE_IS_FREE);
  });

  it('a key or a click brings each of them to the front, with its own words on it', async () => {
    for (const [place, name] of NAMES.entries()) {
      await goTo(place);
      await expect.poll(async () => await window.screen(), { timeout: 10_000 }).toContain(answerFor(name));
    }
    for (const name of NAMES.toReversed()) {
      await window.page.getByText(name, { exact: true }).first().click();
      await expect.poll(async () => await window.screen(), { timeout: 10_000 }).toContain(answerFor(name));
    }
  });

  it('one that was scrolled up is still there when the person comes back', async () => {
    const name = await goTo(1);
    await handsOf(window, CODEX, name).write(`order:long for:${name}`);
    await expect.poll(async () => await window.screen(), { timeout: 20_000 }).toContain('Line 79 of');
    await expect.poll(async () => await window.kind(name), { timeout: 10_000 }).toBe('idle');
    await window.page.keyboard.press('Shift+PageUp');
    await expect.poll(async () => await window.screen(), { timeout: 10_000 }).not.toContain('Line 79 of');
    const seen = await window.screen();
    await goTo(2);
    await expect.poll(async () => await window.screen(), { timeout: 10_000 }).not.toBe(seen);
    await goTo(1);
    await expect.poll(async () => await window.screen(), { timeout: 10_000 }).toBe(seen);
  });

  it.each([['Claude Code', 0], ['Codex', 1]])('%s passes the exam while the other nine work, and the list is never late', async (who, place) => {
    await onlyOneIsFree(place);
    const late: string[] = [];
    for await (const { what, tookMs } of sitTheExam({ window, list, agents }, agentOf(place), NAMES[place] ?? '')) {
      const mark = `${who}, ${what}: ${tookMs.join(' and ')} ms`;
      process.stdout.write(`${mark}\n`);
      if (tookMs.some((took) => took === null || took > SHOWN_WITHIN_MS)) late.push(mark);
    }
    expect(late).toStrictEqual([]);
  });
});

describe('the window is closed', () => {
  it('in the middle of something: it asks first, and a person can stay', async () => {
    expect(await window.close(false)).toStrictEqual({ asked: true, code: null });
    expect(await window.kind('ten')).toBe('working');
  });

  it('and with it every agent ends', async () => {
    const started = await startedBy(window.pid);
    expect(started.length).toBeGreaterThan(NAMES.length);
    const since = Date.now();
    expect(await window.close()).toStrictEqual({ asked: true, code: 0 });
    const tookMs = await goneAfter(started, since, GONE_WITHIN_MS * 2);
    process.stdout.write(`${started.length} processes were gone after ${tookMs} ms\n`);
    expect(tookMs ?? Infinity).toBeLessThan(GONE_WITHIN_MS);
  });

  it('the next time all ten are there, in the same order, and know what was said', async () => {
    window = await OpenedWindow.open({ ...where, env: agents.env });
    await expect.poll(async () => await window.names(), { timeout: 10_000 }).toStrictEqual(NAMES);
    await expect.poll(kinds, { timeout: 60_000 }).toStrictEqual(EVERYONE_IS_FREE);
    for (const [place, name] of NAMES.entries()) {
      await goTo(place);
      await expect.poll(async () => await window.screen(), { timeout: 20_000 }).toContain(answerFor(name));
    }
    expect(await window.close()).toStrictEqual({ asked: false, code: 0 });
  });
});
