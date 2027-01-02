import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AgentNews, Launch } from '@gripterm/core';
import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { codex } from './codex';

const [OLD, NEW] = ['01a2b6fa-c876-7882-b7ea-750349f49cbb', '01a2c1a8-8e88-7ac0-9c3d-96cd844e0e18'];
const cut = (id: string): string => `${id.slice(0, 29)}...`;

let home = '';
let running = new PretendRunning();
let stop = (): void => undefined;
async function launched(conversation: string | null = null): Promise<Launch> {
  const launch = await codex.launch({ name: null, folder: 'C:\\work\\shop', conversation: conversation === null ? null : { id: conversation }, freshId: '', env: { CODEX_HOME: home }, ask: running.ask, paper: 'dark' });
  if ('refused' in launch) throw new Error(launch.refused);
  return launch;
}
beforeEach(async () => {
  vi.useFakeTimers();
  home = mkdtempSync(path.join(tmpdir(), 'gripterm-codex-called-'));
  mkdirSync(path.join(home, 'sessions/2026/12/27'), { recursive: true });
  running = new PretendRunning();
  stop = running.follow(await launched());
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(home, { recursive: true, force: true });
});

/** Somebody has said something in it, so there is a file. */
const isThere = (id: string): void => { writeFileSync(path.join(home, `sessions/2026/12/27/rollout-2026-12-27T04-10-18-${id}.jsonl`), ''); };
/** What its server says of this one from now on. */
function knows({ id, name = null, preview = 'look at the prices', agoS = 0 }: { readonly id: string; readonly name?: string | null; readonly preview?: string; readonly agoS?: number }): void {
  isThere(id);
  const thread = { id, name, preview, createdAt: Math.floor(Date.now() / 1000) - agoS, updatedAt: 0 };
  running.answers([{ id: 1, result: { userAgent: 'x/0.180.0' } }, { id: 2, result: { thread } }].map((line) => JSON.stringify(line)).join('\n'));
}
const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
const title = async (words: string, ms = 10): Promise<void> => { running.title(words); await pass(ms); };
const names = (): readonly AgentNews[] => running.told.filter(({ kind }) => kind === 'name');

describe('what a conversation of Codex is called', () => {
  it('its first words, and the title that is made up after them. A newer one has its number in the place of a name before that', async () => {
    await title(`Ready | ${cut(NEW)} | ${cut(NEW)}`);
    expect([names(), running.questions]).toStrictEqual([[{ kind: 'name', name: null, saidAt: null }], []]);
    knows({ id: NEW, preview: 'look at the prices of all that is in the cart, please' });
    await title(`\u280B Working | ${cut(NEW)} | look at the prices of all that is in the cart, pl...`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'look at the prices of all that is in the cart, please', saidAt: null });
    knows({ id: NEW, name: 'Check | the prices' });
    await title(`\u2819 Working | ${cut(NEW)} | Check | the prices`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'Check | the prices', saidAt: null });
    const asked = running.questions.length;
    for (const words of ['\u280B Working', 'Ready']) await title(`${words} | ${cut(NEW)} | Check | the prices`, 5000);
    expect(running.questions).toHaveLength(asked);
  });

  it('an older version says nothing in its title before somebody has given a name, so it is asked a moment after the turn has begun, and when it is over', async () => {
    await title('Ready');
    await title(`\u280B Working | ${cut(NEW)}`);
    knows({ id: NEW });
    await pass(1500);
    expect(names().at(-1)).toMatchObject({ name: 'look at the prices' });
    const asked = running.questions.length;
    await title(`Ready | ${cut(NEW)}`, 5000);
    expect(running.questions).toHaveLength(asked);
  });

  it('words that do not come while it works are looked for twice, and once more when it is over', async () => {
    await title(`\u280B Working | ${cut(NEW)}`, 60_000);
    knows({ id: NEW });
    await pass(60_000);
    expect(names()).toStrictEqual([{ kind: 'name', name: null, saidAt: null }]);
    await title(`Ready | ${cut(NEW)}`);
    expect(names().at(-1)).toMatchObject({ name: 'look at the prices' });
  });

  it('nobody asks for ever when there is no answer, and then the terminal is called as it was. What the title says is better than nothing', async () => {
    isThere(NEW);
    for (let turn = 0; turn < 20; turn += 1) for (const words of ['\u280B Working', 'Ready']) await title(`${words} | ${cut(NEW)}`, 5000);
    expect([running.questions.length, names()]).toStrictEqual([3, []]);
    await title(`Ready | ${cut(NEW)} | my talk`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'my talk', saidAt: null });
  });
});

describe('the person', () => {
  it('has gone back to an older one: with a name that is as if they had said it now, and with first words alone it is not', async () => {
    await title('Ready');
    await pass(60_000);
    knows({ id: OLD, name: 'main talk', agoS: 9000 });
    const now = Date.now();
    await title(`Ready | ${cut(OLD)} | main talk`);
    expect(running.told.slice(-2)).toStrictEqual([{ kind: 'conversation', id: cut(OLD).slice(0, -3), isOld: true }, { kind: 'name', name: 'main talk', saidAt: now }]);
    // A newer version shows them in the place of a name.
    knows({ id: NEW, name: 'other words', preview: 'other words', agoS: 9000 });
    await title(`Ready | ${cut(NEW)} | other words`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'other words', saidAt: null });
  });

  it('has gone back to one that was begun before they typed here the last time, wherever that was. A new one is begun after that, however late its number comes', async () => {
    const numberAt = (time: number): string => { const hex = time.toString(16).padStart(12, '0'); return `${hex.slice(0, 8)}-${hex.slice(8)}-7ac0-9c3d-96cd844e0e18`; };
    const first = numberAt(Date.now() + 100);
    await pass(20_000);
    await title(`Ready | ${cut(first)}`);
    const beside = numberAt(Date.now());
    await pass(10_000);
    running.typed();
    await title(`Ready | ${cut(beside)}`);
    running.typed();
    const next = numberAt(Date.now() + 5);
    await pass(8000);
    await title(`Ready | ${cut(next)}`);
    expect(running.told.filter(({ kind }) => kind === 'conversation')).toStrictEqual([first, beside, next].map((id) => ({ kind: 'conversation', id: cut(id).slice(0, -3), ...(id === beside ? { isOld: true } : {}) })));
  });

  it('has gone back to one without a name: what the program finds for it later is nobody\'s word', async () => {
    await pass(60_000);
    knows({ id: OLD, agoS: 9000 });
    await title(`Ready | ${cut(OLD)}`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'look at the prices', saidAt: null });
    knows({ id: OLD, name: 'Check the prices', agoS: 9000 });
    await title(`Ready | ${cut(OLD)} | Check the prices`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'Check the prices', saidAt: null });
  });

  it('has gone back while nobody could answer: the title has to do, and the next change of its state brings the whole name, with the time of their coming', async () => {
    await pass(60_000);
    isThere(OLD);
    const now = Date.now();
    await title(`Ready | ${cut(OLD)} | a long name that the title cu...`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'a long name that the title cu...', saidAt: null });
    knows({ id: OLD, name: 'a long name that the title cuts', agoS: 9000 });
    await title(`\u280B Working | ${cut(OLD)} | a long name that the title cu...`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'a long name that the title cuts', saidAt: now });
    const asked = running.questions.length;
    await title(`Ready | ${cut(OLD)} | a long name that the title cu...`);
    expect(running.questions).toHaveLength(asked);
  });

  it('finds the one it was started with called by its first words, also when the titles before had no number', async () => {
    stop();
    knows({ id: OLD, agoS: 9000 });
    running.follow(await launched(OLD));
    await title('Ready');
    await title(`Ready | ${cut(OLD)}`);
    expect(names()).toStrictEqual([{ kind: 'name', name: 'look at the prices', saidAt: null }]);
  });

  it('goes on with the one it was started with, however old that is: nobody has gone back to it', async () => {
    knows({ id: OLD, name: 'main talk', agoS: 9000 });
    running.follow(await launched(OLD));
    await title(`Ready | ${cut(OLD)} | main talk`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'main talk', saidAt: null });
  });

  it('has given it a name, or has branched it off: Codex does not say who has given a name, so that is nobody\'s word', async () => {
    await title(`Ready | ${cut(OLD)}`);
    knows({ id: OLD, name: 'my talk' });
    await title(`Ready | ${cut(OLD)} | my talk`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'my talk', saidAt: null });
    knows({ id: NEW, name: 'my talk' });
    await title(`Ready | ${cut(NEW)} | my talk`);
    expect(names().at(-1)).toStrictEqual({ kind: 'name', name: 'my talk', saidAt: null });
  });
});

it('one question at a time, and one more for what has happened meanwhile: only that one counts. After the end nobody hears an answer', async () => {
  let answer = (): void => undefined;
  running.thinks(async () => { await new Promise<void>((resolve) => { answer = resolve; }); });
  knows({ id: NEW, name: 'one' });
  await title(`Ready | ${cut(NEW)} | one`);
  await title(`Ready | ${cut(NEW)} | two`);
  await title(`Ready | ${cut(NEW)} | three`);
  expect(running.questions).toHaveLength(1);
  knows({ id: NEW, name: 'three' });
  answer();
  await pass(10);
  expect(running.questions).toHaveLength(2);
  answer();
  await pass(10);
  expect(names()).toStrictEqual([{ kind: 'name', name: 'three', saidAt: null }]);
  await title(`Ready | ${cut(NEW)} | four`);
  stop();
  answer();
  await pass(10);
  expect(names()).toHaveLength(1);
});
