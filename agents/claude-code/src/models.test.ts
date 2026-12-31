import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Model } from '@gripterm/core';
import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claudeCode } from './claude-code';

vi.mock('node:fs/promises', { spy: true });

const { models } = claudeCode;
const OPUS = { value: 'opus', resolvedModel: 'claude-opus-5-6', displayName: 'Opus', description: 'For complex work', supportsEffort: true, supportedEffortLevels: ['low', 'high', 'max'] };

let running = new PretendRunning();
let home = '';
beforeEach(() => { running = new PretendRunning(); home = mkdtempSync(path.join(tmpdir(), 'gripterm-models-')); });
afterEach(() => { vi.useRealTimers(); rmSync(home, { recursive: true, force: true }); });
const answers = (all: unknown): void => { running.answers([{ type: 'system' }, { type: 'control_response', response: { subtype: 'success', request_id: 'models', response: { commands: [], models: all } } }].map((line) => `${JSON.stringify(line)}\n`).join('')); };
const all = async (): Promise<readonly Model[] | null | undefined> => await models?.all({ ask: running.ask, env: {} });

describe('the models Claude Code offers', () => {
  it('are told by itself: how each is called, and how much it can think. The usual one of the person has a row there that names no model', async () => {
    answers([{ ...OPUS, value: 'default', displayName: 'Default (recommended)' }, OPUS, { ...OPUS, value: 'opus[1m]', resolvedModel: 'claude-opus-5-6[1m]', displayName: 'Opus (1M context)' }, { value: 'plain' }]);
    expect(await all()).toStrictEqual([
      { id: 'opus', full: 'claude-opus-5-6', title: 'Opus', efforts: ['low', 'high', 'max'] },
      { id: 'opus[1m]', full: 'claude-opus-5-6', title: 'Opus (1M context)', efforts: ['low', 'high', 'max'] },
      { id: 'plain', full: 'plain', title: 'plain', efforts: [] },
    ]);
  });

  it('are asked for without a word to a model, and nothing of the person or of the folder is started for that', async () => {
    answers([]);
    expect(await all()).toStrictEqual([]);
    const [question] = running.questions;
    expect(question?.args).toStrictEqual(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', 'user', '--settings', '{"disableAllHooks":true}']);
    expect([question?.change, running.said.map((words) => JSON.parse(words) as unknown)]).toStrictEqual([{ CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }, [{ type: 'control_request', request_id: 'models', request: { subtype: 'initialize' } }]]);
  });

  it('are unknown when it does not answer, or answers something else', async () => {
    const silent = await all();
    answers('none');
    const strange = await all();
    running.answers(`${JSON.stringify({ type: 'control_response' })}\n`);
    expect([silent, strange, await all()]).toStrictEqual([null, null, null]);
    answers([7, { value: '' }, OPUS]);
    expect(await all()).toHaveLength(1);
  });
});

it('Claude Code works with a model and an effort for one run when its command line says so. What the shell says of the effort would be stronger', () => {
  const model = { id: 'opus', full: 'claude-opus-5-6', title: 'Opus' };
  expect([models?.start({ model, effort: 'high' }), models?.start({ model, effort: null }), models?.start({ model: null, effort: 'high' })]).toStrictEqual([
    { args: ['--model', 'opus', '--effort', 'high'], env: { CLAUDE_CODE_EFFORT_LEVEL: null } }, { args: ['--model', 'opus'], env: {} }, { args: ['--effort', 'high'], env: { CLAUDE_CODE_EFFORT_LEVEL: null } },
  ]);
});

describe('what Claude Code has worked with', () => {
  const ID = '0c5f2b1e-6d8a-4a57-9b0b-3f4a5d6e7f80';
  const UNKNOWN = { model: null, effort: null };
  const at = (minute: number): string => `2026-12-31T07:${String(minute).padStart(2, '0')}:00.000Z`;
  const said = (minute: number, requestedModel: string | undefined, effort: string | undefined, over: object = {}): object => ({ type: 'assistant', isSidechain: false, timestamp: at(minute), requestedModel, effort, message: { role: 'assistant', content: [{ type: 'text', text: 'Hello.' }] }, ...over });
  const calls = (id: string, model: string): object => said(9, model, 'low', { message: { content: [{ type: 'tool_use', id, name: 'mcp__gripterm__open_terminal' }] } });
  const last = async (after: number, id = ID): Promise<unknown> => await models?.last(id, Date.parse(at(after)), { CLAUDE_CONFIG_DIR: home });
  function wrote(...lines: readonly (object | string)[]): void {
    const folder = path.join(home, 'projects/C--work-shop');
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, `${ID}.jsonl`), lines.map((line) => `${typeof line === 'string' ? line : JSON.stringify(line)}\n`).join(''));
  }

  it('stands in the file of its conversation, with every answer. Only what came after that time counts', async () => {
    wrote(said(1, 'claude-haiku-5-5', 'low'), said(5, 'claude-opus-5-6', 'high'), { type: 'user', timestamp: at(6), message: { content: 'the "requestedModel" of it' } });
    expect([await last(2), await last(5), await last(0, '11111111-2222-4333-8444-555555555555')]).toStrictEqual([{ model: 'claude-opus-5-6', effort: 'high' }, UNKNOWN, UNKNOWN]);
  });

  it('is unknown when nobody can read that file', async () => {
    wrote(said(3, 'claude-opus-5-6', 'high'));
    vi.mocked(open).mockRejectedValueOnce(new Error('somebody holds it'));
    expect(await last(0)).toStrictEqual(UNKNOWN);
  });

  it('is not what the program says in the name of the model, nor what a helper works with. Each of the two is looked for by itself', async () => {
    wrote(said(3, 'claude-opus-5-6', 'high'), said(4, 'claude-haiku-5-5', undefined), said(5, 'claude-sonnet-5-6', 'low', { isSidechain: true }), said(6, undefined, undefined, { message: { model: '<synthetic>' } }), '{"requestedModel": cut');
    expect(await last(2)).toStrictEqual({ model: 'claude-haiku-5-5', effort: 'high' });
  });

  it('at a call of a tool stands there a moment later, in the line with that call', async () => {
    vi.useFakeTimers().setTimerTickMode('nextTimerAsync');
    wrote(said(3, 'claude-opus-5-6', 'high'), calls('toolu_1', 'claude-opus-5-6'));
    const heard = models?.caller({ 'claudecode/toolUseId': 'toolu_2' }, ID, { CLAUDE_CONFIG_DIR: home });
    setTimeout(() => { wrote(calls('toolu_1', 'claude-opus-5-6'), { type: 'user', text: 'toolu_2' }, calls('toolu_2', 'claude-haiku-5-5')); }, 80);
    expect(await heard).toStrictEqual({ model: 'claude-haiku-5-5', effort: 'low' });
  });

  it('is unknown when nothing says which call it is, or nothing of it comes in two seconds', async () => {
    vi.useFakeTimers().setTimerTickMode('nextTimerAsync');
    wrote(calls('toolu_1', 'claude-opus-5-6'));
    const from = Date.now();
    const heard = Promise.all([models?.caller({ 'claudecode/toolUseId': 'toolu_2' }, ID, { CLAUDE_CONFIG_DIR: home }), models?.caller({}, ID, {}), models?.caller({ 'claudecode/toolUseId': 'toolu_1' }, null, {})]);
    expect([await heard, Date.now() - from]).toStrictEqual([[UNKNOWN, UNKNOWN, UNKNOWN], 2000]);
  });
});
