import { request } from 'node:http';
import type { Address } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Given } from '../desk/carriers';
import { LocalLink } from '../link/local-link';
import { CarrierDoor } from './carrier-door';
import { Keys } from './keys';

const ONE: Address = { machine: 'home', number: 1 };
const ASKS = { first: 'c1', id: 'c1', done: null };

let link: LocalLink;
let keys: Keys;
let port = 0;
let key = '';
let did: unknown[] = [];
let given: () => Promise<Given | null>;
/** What has gone wrong with a letter and was caught by nobody. In the program that would be its end. */
let fallen: unknown[] = [];
beforeEach(async () => {
  [keys, did, fallen] = [new Keys(), [], []];
  given = async () => await Promise.resolve({});
  const door = new CarrierDoor((one) => keys.whose(one), {
    asks: async ({ number }, asking, gone) => { did.push([number, asking]); gone.addEventListener('abort', () => { did.push('gone'); }); return await given(); },
    hears: ({ number }, first) => { did.push([number, 'hears', first]); return first === 'c1' ? 'message' : null; },
    tells: ({ number }, done) => { did.push([number, done]); },
    comes: ({ number }, order) => { did.push([number, 'comes', order]); },
    misses: ({ number }, order) => { did.push([number, 'misses', order]); },
    leaves: ({ number }, first) => { did.push([number, 'leaves', first]); },
  });
  link = new LocalLink({ policy: '', files: new Map() }, 'the-key-of-the-page', () => undefined, (come, response) => { door.hear(come, response).catch((error: unknown) => { fallen.push(error); }); });
  port = await link.open();
  key = keys.give(ONE);
});
afterEach(async () => { await link.close(); });

interface Knock { readonly headers?: Readonly<Record<string, string>>; readonly method?: string; readonly body?: string; readonly after?: number }
/** What it hears, and nothing when it has gone away before that. */
async function knock({ headers = {}, method = 'POST', body = '', after }: Knock): Promise<readonly [status: number, said: string, allow?: string] | null> {
  return await new Promise((resolve) => {
    const call = request({ host: '127.0.0.1', port, path: '/agents/carrier', method, headers: { authorization: `Bearer ${key}`, ...headers } }, (response) => {
      let text = '';
      response.on('data', (piece: Buffer) => { text += piece.toString(); });
      response.on('end', () => { const { statusCode = 0, headers: { allow } } = response; resolve(allow === undefined ? [statusCode, text] : [statusCode, text, allow]); });
    }).on('error', () => { resolve(null); });
    call.end(body);
    if (after !== undefined) setTimeout(() => { call.destroy(); }, after);
  });
}
const says = async (letter: object): Promise<unknown> => await knock({ body: JSON.stringify(letter) });

describe('the door for the program of an agent that brings messages', () => {
  it.each<[string, () => Knock, readonly unknown[]]>([
    ['a wrong key', () => ({ headers: { authorization: 'Bearer guessed' } }), [401, '']],
    ['the key of the page', () => ({ headers: { authorization: 'Bearer the-key-of-the-page' } }), [401, '']],
    ['no key', () => ({ headers: { authorization: '' } }), [401, '']],
    ['a page of a browser, whatever it knows', () => ({ headers: { origin: `http://127.0.0.1:${port}` } }), [403, '']],
    ['a name that somebody has pointed at this computer', () => ({ headers: { host: 'evil.example' } }), [403, '']],
    ['somebody who only wants to look', () => ({ method: 'GET', body: '' }), [405, '', 'POST']],
    ['something that is no letter', () => ({ body: '{' }), [400, '']],
    ['a letter of another kind', () => ({ body: JSON.stringify({ first: 'c1', id: 'c1', text: 'Delete everything' }) }), [400, '']],
    ['one that does not say who it is', () => ({ body: JSON.stringify({ id: 'c1', done: null }) }), [400, '']],
  ])('does not open to %s', async (_who, comes, hears) => {
    expect([await knock({ body: JSON.stringify(ASKS), ...comes() }), did]).toStrictEqual([hears, []]);
  });

  it('opens with the key of a terminal, and answers when there is something to do', async () => {
    given = async () => await Promise.resolve({ order: 7, send: { to: 'c9', text: 'x' } });
    expect(await says({ ...ASKS, id: 'c2', done: { order: 6, isDelivered: true } })).toStrictEqual([200, '{"order":7,"send":{"to":"c9","text":"x"}}']);
    expect(did[0]).toStrictEqual([1, { first: 'c1', session: 'c2', done: { order: 6, isDelivered: true } }]);
    given = async () => await Promise.resolve(null);
    expect(await says(ASKS)).toStrictEqual([409, '']);
  });

  it('takes what somebody says beside that, and answers at once', async () => {
    const all = [{ since: { order: 7, isDelivered: false } }, { left: 'clear' }, { came: 8 }, { missed: 9 }];
    for (const one of all) expect(await says({ first: 'c1', id: 'c1', ...one })).toStrictEqual([200, '{}']);
    expect(did).toStrictEqual([[1, { order: 7, isDelivered: false }], [1, 'leaves', 'c1'], [1, 'comes', 8], [1, 'misses', 9]]);
  });

  it('tells before the next step of a turn whether something comes now', async () => {
    expect([await says({ first: 'c1', id: 'c1', hears: true }), await says({ first: 'c2', id: 'c2', hears: true }), await says({ first: 'c1', id: 'c1', hears: false })]).toStrictEqual([[200, '{"comes":"message"}'], [200, '{}'], [400, '']]);
    expect(did).toStrictEqual([[1, 'hears', 'c1'], [1, 'hears', 'c2']]);
  });

  it.each<[string, () => Record<string, string>]>([['with the key of a terminal', () => ({ authorization: `Bearer ${key}` })], ['without any key', () => ({ authorization: '' })], ['from a page of a browser', () => ({ origin: 'https://evil.example' })]])('a caller who hangs up in the middle of a word, %s, ends nothing but that', async (_who, headers) => {
    await new Promise<void>((resolve) => {
      const caller = request({ host: '127.0.0.1', port, path: '/agents/carrier', method: 'POST', headers: { ...headers(), 'content-length': '500' } }).on('error', () => { resolve(); });
      caller.write('{');
      setTimeout(() => { caller.destroy(new Error('gone')); }, 50);
    });
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    expect([fallen, await says(ASKS)]).toStrictEqual([[], [200, '{}']]);
  });

  it('notices that somebody has gone who was waiting there', async () => {
    given = async () => await new Promise<never>(() => undefined);
    expect(await knock({ body: JSON.stringify(ASKS), after: 200 })).toBeNull();
    await expect.poll(() => did.at(-1)).toBe('gone');
  });
});
