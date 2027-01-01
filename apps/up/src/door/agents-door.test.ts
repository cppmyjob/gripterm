import { request } from 'node:http';
import type { Address } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalLink } from '../link/local-link';
import { AgentsDoor, type Wish } from './agents-door';
import { Keys } from './keys';

const at = (number: number): Address => ({ machine: 'home', number });
const PAGE = { policy: '', files: new Map() };
const PAGE_KEY = 'the-key-of-the-page';
const UNNAMED = { model: null, effort: null, stage: null, about: {} };

let link: LocalLink;
let keys: Keys;
let port = 0;
let asked: unknown[] = [];
let key = '';
/** What nobody has caught: it would end the whole program. */
let fallen: unknown[] = [];
beforeEach(async () => {
  keys = new Keys();
  [asked, fallen] = [[], []];
  const door = new AgentsDoor((one) => keys.whose(one), {
    version: '9.9.9', agents: () => ['first-agent'], stand: ({ number }) => ({ answers: number === 1 ? ['passed'] : null, expects: number === 1 ? ['passed'] : null, closes: false, isOpened: number === 1 }),
    open: async (by: Address, wish: Wish, isGone: () => boolean) => { asked.push([by.number, wish, isGone()]); return await Promise.resolve({ text: 'It is open.', isError: false }); },
    answer: async (by: Address, word: string) => { asked.push([by.number, word]); if (word === 'broken') throw new Error('nobody thought of this'); return await Promise.resolve({ text: 'Nobody waits for that.', isError: true }); },
    write: async (by: Address, to: number | null, text: string, stage: string | null) => { asked.push([by.number, to, text, ...(stage === null ? [] : [stage])]); return await Promise.resolve({ text: 'It gets it.', isError: false }); },
    close: async (by: Address, number: number, when: 'done' | 'now') => { asked.push([by.number, number, when]); return await Promise.resolve({ text: 'It is closed.', isError: false }); },
    moveTo: async (by: Address, stage: string, waitsFor: string | undefined) => { asked.push([by.number, stage, waitsFor]); return await Promise.resolve({ text: 'It is there.', isError: false }); },
    read: async (by: Address) => { asked.push([by.number, 'reads']); return await Promise.resolve({ text: 'It is slow.', isError: false }); },
    knows: () => undefined,
  }, () => true);
  link = new LocalLink(PAGE, PAGE_KEY, () => undefined, (come, response) => { door.hear(come, response).catch((error: unknown) => { fallen.push(error); }); });
  port = await link.open();
  key = keys.give(at(1));
});
afterEach(async () => { await link.close(); });

interface Knock { readonly headers?: Readonly<Record<string, string>>; readonly method?: string; readonly path?: string; readonly body?: string }
interface Heard { readonly status: number; readonly allow: string | undefined; readonly said: Readonly<Record<string, unknown>> | null }
async function knock({ headers = {}, method = 'POST', path = '/agents', body = '' }: Knock): Promise<Heard> {
  return await new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...headers } }, (response) => {
      let text = '';
      response.on('data', (piece: Buffer) => { text += piece.toString(); });
      response.on('end', () => { resolve({ status: response.statusCode ?? 0, allow: response.headers.allow, said: text === '' ? null : JSON.parse(text) as Record<string, unknown> }); });
    }).on('error', reject).end(body);
  });
}
const letter = (method: string, params?: unknown, id: number | null = 7): string => JSON.stringify({ jsonrpc: '2.0', ...(id === null ? {} : { id }), method, ...(params === undefined ? {} : { params }) });
const ask = async (method: string, params?: unknown): Promise<unknown> => (await knock({ body: letter(method, params) })).said;
const call = async (name: string, args: unknown): Promise<unknown> => await ask('tools/call', { name, arguments: args });

describe('the door for agents', () => {
  it.each<[string, () => Knock, number]>([
    ['a wrong key', () => ({ headers: { authorization: 'Bearer guessed' } }), 401],
    ['the key of the page', () => ({ headers: { authorization: `Bearer ${PAGE_KEY}` } }), 401],
    ['no key', () => ({ headers: { authorization: '' } }), 401],
    ['a page of a browser, whatever it knows', () => ({ headers: { origin: `http://127.0.0.1:${port}` } }), 403],
    ['a name that somebody has pointed at this computer', () => ({ headers: { host: 'evil.example' } }), 403],
    ['somebody who only wants to listen', () => ({ method: 'GET', body: '' }), 405],
    ['something that is no letter', () => ({ body: '{' }), 400],
    ['a letter without a wish', () => ({ body: '{"id":1}' }), 400],
    ['more than anybody has to say', () => ({ body: `{"method":"${'x'.repeat(1_100_000)}"}` }), 413],
  ])('does not open to %s', async (_who, comes, status) => {
    const heard = await knock({ body: letter('tools/list'), ...comes() });
    expect([heard.status, heard.said, asked]).toStrictEqual([status, null, []]);
  });

  it('does not open with a key that another one has replaced, and the key of an agent does not open the one of the page', async () => {
    keys.give(at(1));
    expect((await knock({ body: letter('tools/list') })).status).toBe(401);
    expect((await knock({ method: 'GET', path: '/letters', headers: { 'sec-websocket-protocol': `gripterm, ${key}` } })).status).toBe(404);
  });
});

describe('an agent that opens a terminal', () => {
  const NEEDED = { agent: 'first-agent', folder: '/tests', name: 'the test' };
  const USUAL = { ...NEEDED, words: '', answers: [], closes: false, ...UNNAMED };

  it('may name a model and an effort. What its program sends along goes on with them: that says what it works with itself', async () => {
    const about = { 'maker/turn': { model: 'big' } };
    await ask('tools/call', { name: 'open_terminal', arguments: { ...NEEDED, model: 'small', reasoning_effort: 'high' }, _meta: about });
    await ask('tools/call', { name: 'open_terminal', arguments: NEEDED, _meta: 'strange' });
    expect(asked).toStrictEqual([[1, { ...USUAL, model: 'small', effort: 'high', about }, false], [1, USUAL, false]]);
  });

  it('hears it when these are no texts', async () => {
    expect(JSON.stringify(await call('open_terminal', { ...NEEDED, model: 7 }))).toContain('first_words, model, reasoning_effort and stage are texts too');
    expect(asked).toStrictEqual([]);
  });
});

describe('whatever happens at the door, the program goes on', () => {
  it('when a caller hangs up in the middle of a letter', async () => {
    await new Promise<void>((resolve) => {
      const caller = request({ host: '127.0.0.1', port, path: '/agents', method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-length': '500' } }).on('error', () => { resolve(); });
      caller.write('{');
      setTimeout(() => { caller.destroy(new Error('gone')); }, 50);
    });
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    expect([fallen, (await knock({ body: letter('ping') })).status]).toStrictEqual([[], 200]);
  });

  it('when something falls behind it. The caller hears that', async () => {
    const heard = await knock({ body: letter('tools/call', { name: 'answer', arguments: { word: 'broken' } }) });
    expect([heard.status, heard.said, fallen]).toStrictEqual([500, null, []]);
  });
});

describe('what an agent hears there', () => {
  const WAITED_FOR = /^Whoever opened this terminal waits for one word/u;

  it('is the same in the older and in the newer version of the protocol: who this is and what is expected', async () => {
    expect(await ask('initialize', { protocolVersion: '2025-06-18' })).toStrictEqual({ jsonrpc: '2.0', id: 7, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'gripterm', version: '9.9.9' }, instructions: expect.stringMatching(WAITED_FOR) as unknown } });
    expect(await ask('initialize')).toMatchObject({ result: { protocolVersion: '2025-06-18' } });
    expect(await ask('server/discover')).toMatchObject({ id: 7, result: { resultType: 'complete', supportedVersions: ['2026-07-28'], capabilities: { tools: {} }, instructions: expect.stringMatching(WAITED_FOR) as unknown } });
    expect(await knock({ body: letter('notifications/initialized', undefined, null) })).toStrictEqual({ status: 202, allow: undefined, said: null });
    expect(await ask('ping')).toStrictEqual({ jsonrpc: '2.0', id: 7, result: {} });
    expect(await knock({ body: letter('prompts/list') })).toStrictEqual({ status: 404, allow: undefined, said: { jsonrpc: '2.0', id: 7, error: { code: -32_601, message: 'There is no "prompts/list" here.' } } });
  });

  it('are the tools it may use: the one to answer only where somebody waits for that', async () => {
    const names = async (): Promise<unknown> => ((await ask('tools/list')) as { readonly result: { readonly tools: readonly { readonly name: string }[] } }).result.tools.map(({ name }) => name);
    const first = await names();
    key = keys.give(at(2));
    expect([first, await names()]).toStrictEqual([['send_message', 'read_messages', 'answer'], ['open_terminal', 'send_message', 'read_messages', 'close_terminal']]);
  });

  it('is what came of its wish', async () => {
    expect(await call('open_terminal', { agent: 'first-agent', folder: 'C:\\shop', name: 'test', first_words: 'go', wait_for: ['passed'] })).toStrictEqual({ jsonrpc: '2.0', id: 7, result: { resultType: 'complete', content: [{ type: 'text', text: 'It is open.' }], isError: false } });
    expect(await call('open_terminal', { agent: 'first-agent', folder: 'C:\\shop', name: 'test' })).toMatchObject({ result: { isError: false } });
    expect(await call('answer', { word: 'failed' })).toMatchObject({ result: { content: [{ text: 'Nobody waits for that.' }], isError: true } });
    expect(asked).toStrictEqual([[1, { agent: 'first-agent', folder: 'C:\\shop', name: 'test', words: 'go', answers: ['passed'], closes: false, ...UNNAMED }, false], [1, { agent: 'first-agent', folder: 'C:\\shop', name: 'test', words: '', answers: [], closes: false, ...UNNAMED }, false], [1, 'failed']]);
  });

  it('is what others have written, and that its own words go to the terminal it has named, or to the one that has opened its own', async () => {
    for (const to of ['t12', ' 13 ', 'T14', undefined]) expect(await call('send_message', { text: 'Look at this', ...(to === undefined ? {} : { to }) })).toMatchObject({ result: { isError: false, content: [{ text: 'It gets it.' }] } });
    expect(await call('read_messages', {})).toMatchObject({ result: { isError: false, content: [{ text: 'It is slow.' }] } });
    expect(asked).toStrictEqual([[1, 12, 'Look at this'], [1, 13, 'Look at this'], [1, 14, 'Look at this'], [1, null, 'Look at this'], [1, 'reads']]);
  });

  it('a new terminal stays, or closes by itself, as the agent has said', async () => {
    const wish = { agent: 'first-agent', folder: 'C:\\shop', name: 'test' };
    for (const wanted of ['close', 'stay']) await call('open_terminal', { ...wish, when_done: wanted });
    expect((asked as readonly (readonly [number, Wish])[]).map(([, { closes }]) => closes)).toStrictEqual([true, false]);
    expect(await call('open_terminal', { ...wish, when_done: 'kill' })).toMatchObject({ result: { isError: true } });
  });

  it('a terminal is closed when its work is done, or at once when the agent says so', async () => {
    for (const args of [{ terminal: 't12' }, { terminal: '12', how: 'when_done' }, { terminal: 'T12', how: 'now' }]) expect(await call('close_terminal', args)).toMatchObject({ result: { isError: false, content: [{ text: 'It is closed.' }] } });
    expect(asked).toStrictEqual([[1, 12, 'done'], [1, 12, 'done'], [1, 12, 'now']]);
  });

  it('whoever works for it can work at a stage of its own, by the name of that', async () => {
    await call('open_terminal', { agent: 'first-agent', folder: '/tests', name: 'the test', stage: 'Test' });
    await call('send_message', { text: 'Once more', to: 't2', stage: 'Review' });
    expect(asked).toMatchObject([[1, { name: 'the test', stage: 'Test' }, false], [1, 2, 'Once more', 'Review']]);
    expect([await call('open_terminal', { agent: 'first-agent', folder: '/tests', name: 'x', stage: 7 }), await call('send_message', { text: 'x', stage: 7 })]).toMatchObject([{ result: { isError: true } }, { result: { isError: true } }]);
  });

  it('a card goes to the stage that is named, and waits there for somebody when that is said', async () => {
    for (const args of [{ stage: 'Code' }, { stage: 'Test', waits_for: 'QA' }]) expect(await call('move_to_stage', args)).toMatchObject({ result: { isError: false, content: [{ text: 'It is there.' }] } });
    for (const args of [{}, { stage: 7 }, { stage: 'Code', waits_for: ['QA'] }]) expect(await call('move_to_stage', args)).toMatchObject({ result: { isError: true, content: [{ text: 'Name the stage. waits_for is a text too.' }] } });
    expect(asked).toStrictEqual([[1, 'Code', undefined], [1, 'Test', 'QA']]);
  });

  it('is what a call has to look like when it is another one', async () => {
    expect(await call('open_terminal', { agent: 'first-agent' })).toMatchObject({ result: { isError: true, content: [{ text: 'Name agent, folder and name, each as a text. first_words, model, reasoning_effort and stage are texts too, wait_for a list of texts, and when_done is stay or close.' }] } });
    for (const args of [{}, { text: 'x', to: 'the test' }, { text: 'x', to: 12 }]) expect(await call('send_message', args)).toMatchObject({ result: { isError: true, content: [{ text: 'Write a text. In "to" name a terminal by its number, for example t12. stage is a text too.' }] } });
    expect(await call('answer', {})).toMatchObject({ result: { isError: true, content: [{ text: 'Name the word.' }] } });
    for (const args of [{}, { terminal: 'the test' }, { terminal: 't12', how: 'soon' }]) expect(await call('close_terminal', args)).toMatchObject({ result: { isError: true, content: [{ text: 'Name the terminal by its number, for example t12. how is when_done or now.' }] } });
    expect(await call('close_everything', {})).toMatchObject({ error: { code: -32_602, message: 'There is no tool "close_everything".' } });
    expect([await ask('tools/call'), asked]).toMatchObject([{ error: { code: -32_602 } }, []]);
  });
});
