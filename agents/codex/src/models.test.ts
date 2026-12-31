import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Model } from '@gripterm/core';
import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { codex } from './codex';

vi.mock('node:fs/promises', { spy: true });

const { models } = codex;
const HELLO = { id: 1, result: { userAgent: 'gripterm/0.180.0 (Windows 10.0.26300; x86_64)' } };
const levels = (...all: readonly string[]): readonly object[] => all.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
const SOL = { id: 'gpt-6-sol', model: 'gpt-6-sol', displayName: 'GPT-6-Sol', hidden: false, supportedReasoningEfforts: levels('low', 'high'), defaultReasoningEffort: 'low', isDefault: true };

let running = new PretendRunning();
let home = '';
beforeEach(() => { running = new PretendRunning(); home = mkdtempSync(path.join(tmpdir(), 'gripterm-models-')); });
afterEach(() => { rmSync(home, { recursive: true, force: true }); });
const answers = (...lines: readonly object[]): void => { running.answers(lines.map((line) => JSON.stringify(line)).join('\n')); };
const all = async (): Promise<readonly Model[] | null | undefined> => await models?.all({ ask: running.ask, env: {} });

describe('the models Codex offers', () => {
  it('are told by its own server: how each is called, and how much it can think. One that is hidden is left out', async () => {
    answers(HELLO, { id: 2, result: { data: [SOL, { ...SOL, id: 'gpt-old', model: 'gpt-old', hidden: true }, { ...SOL, id: 'gpt-plain', model: undefined, displayName: '', supportedReasoningEfforts: undefined }], nextCursor: null } });
    expect(await all()).toStrictEqual([
      { id: 'gpt-6-sol', full: 'gpt-6-sol', title: 'GPT-6-Sol', efforts: ['low', 'high'] },
      { id: 'gpt-plain', full: 'gpt-plain', title: 'gpt-plain', efforts: [] },
    ]);
  });

  it('are asked for with its way to its service, and without the plugins of the person. It does not answer for this computer to anybody from outside', async () => {
    answers(HELLO, { id: 2, result: { data: [], nextCursor: null } });
    expect(await all()).toStrictEqual([]);
    expect(running.questions).toStrictEqual([{ args: ['app-server', '-c', 'features.plugins=false', '-c', 'features.remote_control=false'], change: undefined }]);
  });

  it('are asked for once more when nothing comes back, and then nobody knows them', async () => {
    expect([await all(), running.questions.length]).toStrictEqual([null, 2]);
  });

  it('what is told in another way is left out', async () => {
    answers(HELLO, { id: 2, result: { data: [{ displayName: 'nameless' }, { ...SOL, supportedReasoningEfforts: [7, { reasoningEffort: 'low' }] }], nextCursor: null } });
    expect(await all()).toMatchObject([{ id: 'gpt-6-sol', efforts: ['low'] }]);
  });
});

it('Codex works with a model and an effort for one run when its command line says so', () => {
  const model = { id: 'gpt-6-sol', full: 'gpt-6-sol', title: 'GPT-6-Sol' };
  expect([models?.start({ model, effort: 'high' }), models?.start({ model, effort: null }), models?.start({ model: null, effort: 'high' })]).toStrictEqual([
    { args: ['-m', 'gpt-6-sol', '-c', 'model_reasoning_effort="high"'], env: {} }, { args: ['-m', 'gpt-6-sol'], env: {} }, { args: ['-c', 'model_reasoning_effort="high"'], env: {} },
  ]);
});

describe('what it has worked with', () => {
  const ID = '01a2cb0f-e39b-7cd0-82be-adbe51e08816';
  const at = (minute: number): string => `2026-12-31T07:${String(minute).padStart(2, '0')}:00.000Z`;
  const turn = (minute: number, model: string, effort: string): object => ({ timestamp: at(minute), type: 'turn_context', payload: { model, effort } });
  const last = async (after: number, id = ID): Promise<unknown> => await models?.last(id, Date.parse(at(after)), { CODEX_HOME: home });
  function wrote(...lines: readonly (object | string)[]): void {
    const folder = path.join(home, 'sessions/2026/12/31');
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, `rollout-2026-12-31T07-00-00-${ID}.jsonl`), lines.map((line) => `${typeof line === 'string' ? line : JSON.stringify(line)}\n`).join(''));
  }

  it('stands in the file of its conversation, at the beginning of every turn. Only what came after that time counts', async () => {
    wrote(turn(1, 'gpt-5', 'low'), turn(5, 'gpt-6-sol', 'high'), { timestamp: at(6), type: 'event_msg', payload: { message: 'it says "turn_context" here' } }, '{"type":"turn_context", cut');
    expect([await last(2), await last(2, ID.slice(0, 18)), await last(5)]).toStrictEqual([{ model: 'gpt-6-sol', effort: 'high' }, { model: 'gpt-6-sol', effort: 'high' }, { model: null, effort: null }]);
  });

  it('is unknown when there is no such file, or nobody can read it', async () => {
    const nowhere = await last(0);
    wrote(turn(1, 'gpt-5', 'low'));
    vi.mocked(open).mockRejectedValueOnce(new Error('somebody holds it'));
    expect([nowhere, await last(0)]).toStrictEqual(Array(2).fill({ model: null, effort: null }));
  });

  it('is sent along when it calls a tool', async () => {
    const asks = async (about: Readonly<Record<string, unknown>>): Promise<unknown> => await models?.caller(about, null, {});
    expect(await asks({ 'x-codex-turn-metadata': { model: 'gpt-6-sol', reasoning_effort: 'high', sandbox: 'none' } })).toStrictEqual({ model: 'gpt-6-sol', effort: 'high' });
    expect([await asks({}), await asks({ 'x-codex-turn-metadata': 'gpt' })]).toStrictEqual(Array(2).fill({ model: null, effort: null }));
  });
});
