import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Earlier, Launch, LaunchPlan, NotNow } from '@gripterm/core';
import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codex } from './codex';

const WHOLE = '01a2b6fa-c876-7882-b7ea-750349f49cbb';
const CUT = '01a2b6fa-c876-7882-b7ea-75034';

let home = '';
beforeEach(() => { home = mkdtempSync(path.join(tmpdir(), 'gripterm-codex-')); });
afterEach(() => { rmSync(home, { recursive: true, force: true }); });

function remember(id: string): void {
  const day = path.join(home, 'sessions/2026/12/27');
  mkdirSync(day, { recursive: true });
  writeFileSync(path.join(day, `rollout-2026-12-27T04-10-18-${id}.jsonl`), '');
}

const plan = (conversation: string | null): LaunchPlan => ({
  name: null, folder: '/work', conversation: conversation === null ? null : { id: conversation }, freshId: 'fresh', env: { CODEX_HOME: home }, ask: async () => await Promise.resolve(null), paper: 'dark',
});
async function launched(conversation: string | null = null): Promise<Launch> {
  const launch: Launch | NotNow = await codex.launch(plan(conversation));
  if ('refused' in launch) throw new Error(launch.refused);
  return launch;
}

const TITLE = ['-c', "tui.terminal_title=['activity','run-state','session-id','thread-title']"];

describe('how it is started', () => {
  it('is asked to write its state into the title, for this run only', async () => {
    const launch = await launched();
    expect(launch.args).toStrictEqual(TITLE);
    expect(launch.env).toStrictEqual({});
    expect(launch.conversation).toBeNull();
  });

  it('goes on with a conversation whose number the title had cut', async () => {
    remember('01a2b6fb-07ba-77d0-a40b-57290be505d1');
    remember(WHOLE);
    const launch = await launched(CUT);
    expect(launch.args).toStrictEqual(['resume', WHOLE, ...TITLE]);
    expect(launch.conversation).toBe(WHOLE);
  });

  it('starts a new one when nothing was said in the old one', async () => {
    expect((await launched(CUT)).args).toStrictEqual(TITLE);
  });

  it('has a conversation as long as its file is there, also by the beginning of its number', () => {
    remember(WHOLE);
    expect([WHOLE, CUT, '01a2b6fb-07ba-77d0-a40b-57290be505d1'].map((id) => codex.hasConversation?.(id, { CODEX_HOME: home }))).toStrictEqual([true, true, false]);
  });

  it.each(['../../secrets', '*', ''])('does not look for a conversation called "%s"', async (id) => {
    remember(WHOLE);
    expect((await launched(id)).args).toStrictEqual(TITLE);
  });
});

it('takes what it is to begin with as its last words, whatever they look like', () => {
  expect(codex.beginsWith?.('resume it')).toStrictEqual(['--', 'resume it']);
});

describe('the conversations it has had in a folder', () => {
  const told = async (...rows: readonly object[]): Promise<readonly Earlier[] | null | undefined> => {
    const running = new PretendRunning();
    if (rows.length > 0) running.answers([{ id: 1, result: { userAgent: 'x/0.180.0' } }, { id: 2, result: { data: rows, nextCursor: null } }].map((line) => JSON.stringify(line)).join('\n'));
    const answer = await codex.earlier?.({ folder: '/work', env: {}, ask: running.ask }, 200);
    if (rows.length > 0) expect(running.said.join('')).toContain('"limit":100,"sortKey":"updated_at","cwd":"/work"');
    return answer;
  };

  it('are told by its own server, by a name or by their first words. One in which nobody has said anything is none', async () => {
    const row = { preview: 'look at the prices', name: null, createdAt: 1_798_545_378, updatedAt: 1_798_568_428 };
    expect(await told({ ...row, id: 'a', name: 'Check the prices' }, { ...row, id: 'b' }, { ...row, id: 'c', preview: '' })).toStrictEqual([
      { id: 'a', called: 'Check the prices', isNamed: true, at: 1_798_568_428_000 },
      { id: 'b', called: 'look at the prices', isNamed: false, at: 1_798_568_428_000 },
    ]);
  });

  it('nobody knows them when it does not answer', async () => {
    expect(await told()).toBeNull();
  });
});

describe('what its title says', () => {
  it.each([
    [`\u280B Working | ${CUT}...`, { kind: 'working' }],
    ['\u2819 Thinking', { kind: 'working' }],
    // A command in the background, not a question.
    [`\u280B Waiting | ${CUT}...`, { kind: 'working' }],
    [`Ready | ${CUT}...`, { kind: 'idle' }],
    ['Starting', { kind: 'starting' }],
    [`[ ! ] Action Required | ${CUT}...`, { kind: 'waiting', about: null }],
    [`[ . ] Action Required | ${CUT}...`, { kind: 'waiting', about: null }],
    ['Resting | 01a2', { kind: 'unclear' }],
  ] as const)('%s', async (title, state) => {
    const running = new PretendRunning();
    running.follow(await launched());
    running.title(title);
    expect(running.state).toStrictEqual(state);
  });

  it.each(['', '  ', 'C:\\Users\\me\\codex.exe', '/usr/local/bin/codex'])('"%s" says nothing', async (title) => {
    const running = new PretendRunning();
    running.follow(await launched());
    running.title(title);
    expect(running.told).toStrictEqual([]);
  });

  it('a conversation, as soon as it is there and whenever it changes', async () => {
    const running = new PretendRunning();
    running.follow(await launched());
    ['Ready', `Ready | ${CUT}...`, `\u280B Working | ${CUT}...`, 'Ready | 01a2b6fb-07ba-77d0-a40b-57290...'].forEach((title) => { running.title(title); });
    expect(running.told.filter((news) => news.kind === 'conversation').map(({ id }) => id)).toStrictEqual([CUT, '01a2b6fb-07ba-77d0-a40b-57290']);
  });

  it('nothing, when a command has put its own name there: on Windows it shares the console with the agent', async () => {
    const running = new PretendRunning();
    running.follow(await launched());
    ['Ready', `\u280B Working | ${CUT}...`, 'npm run build', 'Administrator: Windows PowerShell'].forEach((title) => { running.title(title); });
    expect(running.told.flatMap((news) => (news.kind === 'state' ? [news.state.kind] : []))).toStrictEqual(['idle', 'working']);
  });

  it('nothing new about a conversation whose whole number is known already', async () => {
    remember(WHOLE);
    const running = new PretendRunning();
    running.follow(await launched(CUT));
    running.title(`Ready | ${CUT}...`);
    expect(running.told).toStrictEqual([{ kind: 'state', state: { kind: 'idle' } }]);
  });
});

it('leaves nothing behind when it is told to stop', async () => {
  const running = new PretendRunning();
  const stop = running.follow(await launched());
  stop();
  expect(running.questions).toStrictEqual([]);
});

it('keeps its conversations for itself, and not its settings', () => {
  expect(['sessions/2026/12/29/rollout.jsonl', 'config.toml'].map((file) => codex.isItsOwn?.(path.join(home, file), { CODEX_HOME: home }))).toStrictEqual([true, false]);
});

it('has a name for people and a program to look for', () => {
  expect([codex.kind, codex.title, codex.command]).toStrictEqual(['codex', 'Codex', 'codex']);
});
