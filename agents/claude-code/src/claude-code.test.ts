import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import type { Launch, LaunchPlan, NotNow } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PretendRunning } from '@gripterm/testkit';
import { claudeCode } from './claude-code';

const SAID = '0c5f2b1e-6d8a-4a57-9b0b-3f4a5d6e7f80';

let home = '';
beforeEach(() => {
  // Fifty times faster than the clock on the wall.
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 1000 });
  home = mkdtempSync(path.join(tmpdir(), 'gripterm-claude-'));
  mkdirSync(path.join(home, 'projects/C--work-shop'), { recursive: true });
  mkdirSync(path.join(home, 'projects/C--work-other'), { recursive: true });
  writeFileSync(path.join(home, `projects/C--work-shop/${SAID}.jsonl`), '');
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(home, { recursive: true, force: true });
});

const plan = (conversation: string | null, printed: string | null = '[]'): LaunchPlan => ({
  name: null, folder: '/work', conversation: conversation === null ? null : { id: conversation }, freshId: 'fresh', env: { CLAUDE_CONFIG_DIR: home }, ask: async () => await Promise.resolve(printed), paper: 'dark',
});
function launched(answer: Launch | NotNow): Launch {
  if ('refused' in answer) throw new Error(answer.refused);
  return answer;
}

describe('a new conversation', () => {
  it('gets a number we know from the first second, and the name the person has written. Without one it is left to the program to call it something', async () => {
    const launch = launched(await claudeCode.launch(plan(null)));
    expect([launch.args, launch.conversation]).toStrictEqual([['--session-id', 'fresh'], 'fresh']);
    for (const isKnown of [false, true]) expect(launched(await claudeCode.launch({ ...plan(null), name: { words: 'the shop', isKnown } })).args).toStrictEqual(['--session-id', 'fresh', '--name=the shop']);
  });

  it.each([
    ['nothing was said in the old one', '11111111-2222-4333-8444-555555555555'],
    ['the number is not a number', '../../projects/C--work-shop/x'],
  ])('is started when %s', async (_when, id) => {
    expect(launched(await claudeCode.launch(plan(id))).args).toStrictEqual(['--session-id', 'fresh']);
  });
});

describe('what the agents in other terminals have to say', () => {
  const TIME = 'CLAUDE_CODE_USER_DIALOG_TIMEOUT_MS';
  const folder = (): string => path.join(home, 'shop');
  const starts = async (files: Readonly<Record<string, object>>, env: LaunchPlan['env'] = {}): Promise<unknown> => {
    rmSync(path.join(folder(), '.claude'), { recursive: true, force: true });
    mkdirSync(path.join(folder(), '.claude'), { recursive: true });
    for (const [file, settings] of Object.entries({ 'settings.json': {}, ...files })) writeFileSync(path.join(home, file), JSON.stringify(settings));
    const launch = launched(await claudeCode.launch({ ...plan(null), folder: folder(), env: { ...plan(null).env, ...env } }));
    return [launch.keepsToItself ?? false, launch.env[TIME] ?? null];
  };
  const [HERE, OF_ALL, THEIRS] = ['shop/.claude/settings.local.json', 'shop/.claude/settings.json', 'settings.json'];

  it.each<[string, Readonly<Record<string, object>>, boolean]>([
    ['is brought by its own program', {}, false],
    ['and also when they have said so', { [THEIRS]: { crossSessionInbound: 'accept' } }, false],
    ['is not when they want to hear nothing of others', { [THEIRS]: { crossSessionInbound: 'refuse' } }, true],
    ['nor when they want to be asked each time, and a nearer setting does not change that', { [THEIRS]: { crossSessionInbound: 'hold' }, [HERE]: { crossSessionInbound: 'accept' } }, true],
    ['nor when those who work on the project want it so', { [OF_ALL]: { crossSessionInbound: 'refuse' } }, true],
  ])('%s', async (_what, files, keepsToItself) => {
    expect(await starts(files)).toStrictEqual([keepsToItself, '0']);
  });

  it('waits there as long as it takes when its program asks them about it, unless they have chosen a time. What stands in the settings of a project does not count for that', async () => {
    const chosen = { dialogExpiry: '10m' };
    expect([await starts({ [THEIRS]: chosen }), await starts({ [HERE]: chosen }), await starts({ [OF_ALL]: chosen }), await starts({}, { [TIME]: '60000' })]).toStrictEqual([[false, null], [false, null], [false, '0'], [false, null]]);
  });
});

describe('on light paper', () => {
  const write = (file: string, settings: object): void => {
    mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
    writeFileSync(path.join(home, file), JSON.stringify(settings));
  };
  const begins = async (paper: LaunchPlan['paper']): Promise<unknown> => { const { args, env } = launched(await claudeCode.launch({ ...plan(null), folder: path.join(home, 'shop'), paper })); return [args.slice(2), env.COLORFGBG ?? null]; };
  const asked = (theme: string): unknown => [[`--settings={"theme":"${theme}"}`], null];

  it.each<[string, Readonly<Record<string, object>>, unknown]>([
    ['nobody has chosen a look', {}, asked('light')],
    ['a dark one was chosen for colours that somebody tells apart badly', { 'settings.json': { theme: 'dark-daltonized' } }, asked('light-daltonized')],
    ['a dark one in the sixteen colours was chosen for this project', { 'settings.json': { theme: 'light' }, 'shop/.claude/settings.json': { theme: 'dark-ansi' } }, asked('light-ansi')],
    ['a dark one was chosen long ago', { '.claude.json': { theme: 'dark' } }, asked('light')],
    ['a light one was chosen', { 'settings.json': { theme: 'light-daltonized' } }, [[], null]],
    ['one of their own was chosen, and nobody knows for what paper', { 'settings.json': { theme: 'custom:mine' } }, [[], null]],
    ['it is to go by the paper, and is told of that', { '.claude.json': { theme: 'auto' } }, [[], '0;15']],
  ])('a light look is asked for in this run, and none when somebody has one: %s', async (_what, files, is) => {
    for (const [file, settings] of Object.entries(files)) write(file, settings);
    expect(await begins('light')).toStrictEqual(is);
    expect(await begins('dark')).toStrictEqual([[], null]);
  });
});

it('takes what it is to begin with as its last words, whatever they look like', () => {
  expect(claudeCode.beginsWith?.('--resume it')).toStrictEqual(['--', '--resume it']);
  // Otherwise these words alone would update the program, or show what it is good for.
  expect(['update', 'setup-token', '/init', 'update it', '42'].map((words) => claudeCode.beginsWith?.(words)[1])).toStrictEqual(['update ', 'setup-token ', '/init', 'update it', '42']);
});

describe('an old conversation', () => {
  it('is gone on with, and is called as it was. A name the person has written since is given to it once', async () => {
    const launch = launched(await claudeCode.launch(plan(SAID)));
    expect([launch.args, launch.conversation]).toStrictEqual([['--resume', SAID], SAID]);
    const args = async (isKnown: boolean): Promise<readonly string[]> => launched(await claudeCode.launch({ ...plan(SAID), name: { words: 'shop', isKnown } })).args;
    expect([await args(true), await args(false)]).toStrictEqual([['--resume', SAID], ['--resume', SAID, '--name=shop']]);
  });

  it('hears of such a name, and says so', async () => {
    const running = new PretendRunning();
    running.answers(JSON.stringify([{ pid: running.pid, sessionId: SAID, status: 'idle', name: 'shop' }]));
    const stop = running.follow(launched(await claudeCode.launch({ ...plan(SAID), name: { words: 'shop', isKnown: false } })));
    running.title('\u2733 shop');
    await vi.waitFor(() => { expect(running.told.map(({ kind }) => kind)).toContain('knows-name'); });
    stop();
  });

  it('is left alone while it is open somewhere else: two programs would spoil its record', async () => {
    const open = JSON.stringify([{ pid: 7, sessionId: SAID, status: 'idle' }]);
    expect(await claudeCode.launch(plan(SAID, open))).toStrictEqual({ refused: 'This conversation is open in another terminal. Close it there first.' });
  });

  it('is gone on with when the other one was only saying goodbye', async () => {
    const open = JSON.stringify([{ pid: 7, sessionId: SAID, status: 'idle' }]);
    let looks = 0;
    const answer = await claudeCode.launch({ ...plan(SAID), ask: async () => { looks += 1; return await Promise.resolve(looks < 6 ? open : '[]'); } });
    expect(launched(answer).args[0]).toBe('--resume');
  });

  it('is there as long as its file is', () => {
    const { env } = plan(SAID);
    expect([claudeCode.hasConversation?.(SAID, env), claudeCode.hasConversation?.('00000000-0000-4000-8000-000000000000', env)]).toStrictEqual([true, false]);
  });

  it('is gone on with when nobody can say who has it open', async () => {
    expect(launched(await claudeCode.launch(plan(SAID, null))).args[0]).toBe('--resume');
  });
});

describe('its environment', () => {
  it('does not carry the names of another run, and one key does not send it to the background', async () => {
    const { env } = launched(await claudeCode.launch(plan(null)));
    expect(env.CLAUDE_CODE_DISABLE_AGENT_VIEW).toBe('1');
    expect(env).toMatchObject({ CLAUDECODE: null, CLAUDE_CODE_CHILD_SESSION: null, CLAUDE_CODE_SESSION_ID: null, CLAUDE_CODE_SSE_PORT: null, CLAUDE_CODE_CHILD_NOTES_DIR: null, CLAUDE_CODE_SESSION_ATTENDED: null, CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS: null });
  });

  it('asks for the whole address of every file it names, unless the person has chosen about that', async () => {
    expect(launched(await claudeCode.launch(plan(null))).env.FORCE_HYPERLINK).toBe('1');
    expect(launched(await claudeCode.launch({ ...plan(null), env: { CLAUDE_CONFIG_DIR: home, Force_Hyperlink: '0' } })).env).not.toHaveProperty('FORCE_HYPERLINK');
  });

  it('keeps what the person chose', async () => {
    const { env } = launched(await claudeCode.launch(plan(null)));
    expect(Object.keys(env).filter((name) => /CONFIG_DIR|EFFORT|MODEL|^ANTHROPIC/u.test(name))).toStrictEqual([]);
  });
});

it('has a name for people and a program to look for', () => {
  expect([claudeCode.kind, claudeCode.title, claudeCode.command]).toStrictEqual(['claude-code', 'Claude Code', 'claude']);
});

describe('what it writes beside the project', () => {
  const folderOf = async (settings: Readonly<Record<string, string>>): Promise<string | undefined> => {
    for (const [file, text] of Object.entries(settings)) {
      mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
      writeFileSync(path.join(home, file), text);
    }
    return await claudeCode.papers?.({ env: { CLAUDE_CONFIG_DIR: home }, folder: path.join(home, 'shop') });
  };

  it('plans lie in its own folder', async () => {
    expect(await folderOf({})).toBe(path.join(home, 'plans'));
    expect(await folderOf({ 'settings.json': 'no settings at all' })).toBe(path.join(home, 'plans'));
  });

  it('or where the person wants them, and the settings nearest to the project count', async () => {
    expect(await folderOf({ 'settings.json': '{ "plansDirectory": "~/plans" }' })).toBe(path.join(homedir(), 'plans'));
    expect(await folderOf({ 'shop/.claude/settings.json': '{ "plansDirectory": "./docs/plans" }' })).toBe(path.join(home, 'shop/docs/plans'));
    expect(await folderOf({ 'shop/.claude/settings.local.json': `{ "plansDirectory": ${JSON.stringify(path.join(home, 'elsewhere'))} }` })).toBe(path.join(home, 'elsewhere'));
  });

  it('its conversations and what its commands have printed are its own. Its plans and its notes are there to be read', () => {
    const files = ['projects/shop/1a2b.jsonl', 'projects/shop/1a2b/tool-results/b4.txt', 'projects/shop/memory/prices.md', 'plans/delivery.md', 'settings.json'];
    expect(files.map((file) => claudeCode.isItsOwn?.(path.join('home', 'me', file), { CLAUDE_CONFIG_DIR: path.join('home', 'me') }))).toStrictEqual([true, true, false, false, false]);
  });

  it('copies of a repository it works in lie inside of it', () => {
    expect(claudeCode.copies).toBe('.claude/worktrees');
  });
});
