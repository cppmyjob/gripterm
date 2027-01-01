import { type IncomingMessage, request } from 'node:http';
import type { Address } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalLink } from '../link/local-link';
import { AgentsDoor } from './agents-door';
import type { Standing } from './tools';

const SOON = { timeout: 10_000, interval: 10 };
const ONE: Address = { machine: 'home', number: 1 };
const ALONE: Standing = { isOpened: false, answers: null, expects: null, closes: false };
const withStages = (...stages: readonly string[]): Standing => ({ ...ALONE, work: { stages, people: [] } });

let link: LocalLink;
let door: AgentsDoor;
let port = 0;
let standing: Standing = ALONE;
let isThere = true;
/** What is known of the one agent: its tools, and whether it listens. */
let known: unknown[] = [];
const nothing = async (): Promise<{ text: string; isError: boolean }> => await Promise.resolve({ text: '', isError: false });
beforeEach(async () => {
  [standing, isThere, known] = [ALONE, true, []];
  door = new AgentsDoor((key) => (key === 'its key' && isThere ? ONE : null), {
    version: '1', agents: () => ['first-agent'], stand: () => standing, open: nothing, answer: nothing, write: nothing, read: nothing, close: nothing, moveTo: nothing,
    knows: ({ number }, tools, listens) => { known.push([number, tools.includes('move_to_stage'), listens]); },
  }, () => isThere);
  link = new LocalLink({ policy: '', files: new Map() }, 'x', () => undefined, (come, response) => { void door.hear(come, response); });
  port = await link.open();
});
afterEach(async () => {
  vi.useRealTimers();
  isThere = false;
  door.changed();
  await link.close();
});

const knock = (method: string, params: unknown, id: number | string = 7): { readonly said: () => string; readonly isOver: () => boolean; readonly type: () => string | undefined; readonly hangUp: () => void } => {
  let text = '';
  let response: IncomingMessage | null = null;
  const asks = request({ host: '127.0.0.1', port, path: '/agents', method: 'POST', headers: { authorization: 'Bearer its key', 'content-type': 'application/json' } }, (come) => {
    response = come;
    come.setEncoding('utf8').on('data', (piece: string) => { text += piece; }).on('error', () => undefined);
  }).on('error', () => undefined);
  asks.end(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
  return { said: () => text, isOver: () => response?.complete === true, type: () => response?.headers['content-type'], hangUp: () => { asks.destroy(); } };
};
/** All that was written to it, without what only keeps the line open. */
const letters = (said: string): readonly unknown[] => said.split('\n\n').filter((one) => one.startsWith('data: ')).map((one) => JSON.parse(one.slice('data: '.length)) as unknown);
const listens = (id: number | string = 7): ReturnType<typeof knock> => knock('subscriptions/listen', { notifications: { toolsListChanged: true, promptsListChanged: true } }, id);
const asksForTools = async (): Promise<void> => { const { isOver } = knock('tools/list', {}); await expect.poll(isOver, SOON).toBe(true); };
const heardOf = (id: number | string): { readonly _meta: unknown } => ({ _meta: { 'io.modelcontextprotocol/subscriptionId': id } });
const BEGUN = (id: number | string = 7): unknown => ({ jsonrpc: '2.0', method: 'notifications/subscriptions/acknowledged', params: { ...heardOf(id), notifications: { toolsListChanged: true } } });
const ANOTHER = (id: number | string = 7): unknown => ({ jsonrpc: '2.0', method: 'notifications/tools/list_changed', params: heardOf(id) });
const stands = (now: Standing): void => { standing = now; door.changed(); };

it('whoever asks for that hears when there is another tool, or one less. Other words about the same ones are no news: an agent reads all it knows once more with each', async () => {
  await asksForTools();
  const one = listens('a');
  await expect.poll(() => letters(one.said()), SOON).toStrictEqual([BEGUN('a')]);
  expect(one.type()).toBe('text/event-stream');
  stands(withStages('Plan'));
  stands(withStages('Plan', 'Code'));
  await expect.poll(() => letters(one.said()), SOON).toStrictEqual([BEGUN('a'), ANOTHER('a')]);
  stands(ALONE);
  await expect.poll(() => letters(one.said()), SOON).toStrictEqual([BEGUN('a'), ANOTHER('a'), ANOTHER('a')]);
  expect(one.isOver()).toBe(false);
});

it('what has changed between its question and that is told at once', async () => {
  await asksForTools();
  stands(withStages('Plan'));
  const one = listens();
  await expect.poll(() => letters(one.said()), SOON).toStrictEqual([BEGUN(), ANOTHER()]);
});

it('each agent listens once: the newer line takes the place of the one before', async () => {
  const [first, second] = [listens(1), listens(2)];
  await expect.poll(() => [first, second].filter(({ isOver }) => isOver()).length, SOON).toBe(1);
  const stays = first.isOver() ? { line: second, id: 2 } : { line: first, id: 1 };
  stands(withStages('Plan'));
  await expect.poll(() => letters(stays.line.said()), SOON).toStrictEqual([BEGUN(stays.id), ANOTHER(stays.id)]);
});

it('the line is over when the program of the agent is, and when another one is started there', async () => {
  const one = listens();
  await expect.poll(() => letters(one.said()), SOON).toHaveLength(1);
  isThere = false;
  door.changed();
  await expect.poll(one.isOver, SOON).toBe(true);
  isThere = true;
  const next = listens(8);
  await expect.poll(() => letters(next.said()), SOON).toHaveLength(1);
  door.leaves(ONE);
  await expect.poll(next.isOver, SOON).toBe(true);
});

it('something goes over a silent line every few seconds, so nobody takes it for a dead one', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const one = listens();
  await expect.poll(() => letters(one.said()), SOON).toHaveLength(1);
  vi.advanceTimersByTime(30_000);
  await expect.poll(() => one.said().split(': keepalive\n\n').length - 1, SOON).toBe(2);
});

it('whether the agent knows a tool is known: it was given it with the list, or it listens and will ask', async () => {
  await asksForTools();
  const one = listens();
  await expect.poll(() => known.length, SOON).toBe(2);
  one.hangUp();
  await expect.poll(() => known.length, SOON).toBe(3);
  standing = withStages('Plan');
  await asksForTools();
  expect(known).toStrictEqual([[1, false, false], [1, false, true], [1, false, false], [1, true, false]]);
});

it('only the version that has this way says so, and there is nothing else to hear', async () => {
  const said = async (method: string, params: unknown = {}): Promise<unknown> => { const one = knock(method, params); await expect.poll(one.isOver, SOON).toBe(true); return JSON.parse(one.said()); };
  expect([await said('server/discover'), await said('initialize')]).toMatchObject([{ result: { capabilities: { tools: { listChanged: true } } } }, { result: { capabilities: { tools: {} } } }]);
  expect(JSON.stringify(await said('initialize'))).not.toContain('listChanged');
  expect(await said('subscriptions/listen', { notifications: { promptsListChanged: true } })).toMatchObject({ error: { code: -32_602, message: 'Only toolsListChanged can be heard here.' } });
});
