import { PretendRunning } from '@gripterm/testkit';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Thread, threadOf, threads } from './threads';

let running = new PretendRunning();
beforeEach(() => { running = new PretendRunning(); });

const hello = (version: string): object => ({ id: 1, result: { userAgent: `gripterm/${version} (Windows 10.0.26300; x86_64)` } });
const NEWS = { method: 'remoteControl/status/changed', params: {} };
const REFUSAL = { id: 2, error: { code: -32_600, message: 'thread not loaded' } };
const thread = (id: string, over: object = {}): object => ({ id, preview: 'look at the prices', createdAt: 1_798_545_378, updatedAt: 1_798_568_428, cwd: 'C:\\work\\shop', name: null, ...over });
const list = (id: number, data: readonly object[], nextCursor: string | null = null): object => ({ id, result: { data, nextCursor } });
const answers = (...lines: readonly object[]): void => { running.answers(lines.map((line) => JSON.stringify(line)).join('\n')); };
const said = (): readonly { readonly id?: number; readonly method: string; readonly params?: object }[] => running.said.flatMap((words) => words.trimEnd().split('\n')).map((line) => JSON.parse(line) as { method: string });
const asked = async (most = 25): Promise<readonly Thread[] | null> => await threads(running.ask, { folder: 'C:\\work\\shop', most });

describe('the conversations Codex has had in a folder', () => {
  it('are told by its own server: how each is called, how it began, and when', async () => {
    answers(hello('0.129.0'), NEWS, list(2, [thread('a', { name: 'Check the prices' }), thread('b', { preview: '' })]));
    expect(await asked()).toStrictEqual([
      { id: 'a', name: 'Check the prices', words: 'look at the prices', bornAt: 1_798_545_378_000, saidAt: 1_798_568_428_000 },
      { id: 'b', name: null, words: null, bornAt: 1_798_545_378_000, saidAt: 1_798_568_428_000 },
    ]);
    expect(said()).toMatchObject([{ id: 1, method: 'initialize' }, { method: 'initialized' }, { id: 2, method: 'thread/list' }]);
  });

  it('a newer version gives the first words for a name as long as there is no other one, and cuts them. That is none', async () => {
    const preview = 'look at the prices\nof the delivery and tell me where each of them comes from';
    const names = ['look at the prices of the delivery and tell me where each o\u2026', 'look at the prices of the delivery and tell me where each of them comes from', 'look at the prices', 'Prices\u2026'];
    answers(hello('0.180.0'), list(2, names.map((name) => thread('a', { name, preview }))));
    expect((await asked())?.map(({ name }) => name)).toStrictEqual([null, null, 'look at the prices', 'Prices\u2026']);
  });

  it('the server calls nobody: its plugins are off, and its way out leads to where nobody is', async () => {
    answers(hello('0.180.0'), list(2, []));
    await asked();
    expect(running.questions).toStrictEqual([{ args: ['app-server', '-c', 'features.plugins=false'], change: { HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9', ALL_PROXY: 'http://127.0.0.1:9', NO_PROXY: '' } }]);
  });

  it.each([['0.180.0', { modelProviders: [], currentAccountOnly: true }], ['1.2.3', { modelProviders: [], currentAccountOnly: true }], ['0.129.0', {}]])('are those that its own list shows, and version %s asks in its own way', async (version, params) => {
    answers(hello(version), list(2, []));
    expect(await asked()).toStrictEqual([]);
    expect(said().at(-1)?.params).toStrictEqual({ limit: 25, sortKey: 'updated_at', cwd: 'C:\\work\\shop', ...params });
  });

  it('come a hundred at a time, until there are enough or no more', async () => {
    const many = (from: string): readonly object[] => Array.from({ length: 100 }, (_, number) => thread(`${from}${number}`));
    answers(hello('0.180.0'), list(2, many('a'), 'next'), list(3, many('b'), 'more'));
    expect((await asked(200))?.length).toBe(200);
    expect(said().slice(-2).map(({ params }) => params)).toMatchObject([{ limit: 100 }, { limit: 100, cursor: 'next' }]);
    answers(hello('0.180.0'), list(2, many('a'), 'next'), list(3, [thread('b')]));
    expect((await asked(200))?.length).toBe(101);
  });
});

describe('one of them', () => {
  it('is asked for by its number', async () => {
    answers(hello('0.180.0'), NEWS, { id: 2, result: { thread: thread('a', { name: 'main talk' }) } });
    expect(await threadOf(running.ask, 'a')).toMatchObject({ id: 'a', name: 'main talk', words: 'look at the prices', bornAt: 1_798_545_378_000 });
    expect(said()).toMatchObject([{ method: 'initialize' }, { method: 'initialized' }, { method: 'thread/read', params: { threadId: 'a', includeTurns: false } }]);
  });
});

describe('nobody knows them', () => {
  const both = async (): Promise<readonly unknown[]> => [await asked(), await threadOf(running.ask, 'a')];

  it('when it cannot be asked, or refuses', async () => {
    expect(await both()).toStrictEqual([null, null]);
    answers(hello('0.180.0'), REFUSAL);
    expect(await both()).toStrictEqual([null, null]);
  });

  it('of what is told in another way that one is left out', async () => {
    running.answers(['no JSON', '7', JSON.stringify(hello('')), JSON.stringify(list(2, [thread('a'), { id: 7 }, thread('b', { createdAt: 'today', name: 8, preview: null }), 'x' as unknown as object]))].join('\n'));
    expect(await asked()).toMatchObject([{ id: 'a' }, { id: 'b', name: null, words: null, bornAt: 0 }]);
  });
});
