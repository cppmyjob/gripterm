import { request } from 'node:http';
import { type Socket, connect } from 'node:net';
import type { ProgramLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { LocalLink, type Visitor } from './local-link';

const SOON = { timeout: 40_000 };
const KEY = 'the-right-key';
const PAGE = { policy: "default-src 'none'", files: new Map([['/', { type: 'text/html', body: Buffer.from('<html>') }]]) };

let visitors: Visitor[] = [];
let link = new LocalLink(PAGE, KEY, () => undefined);
let port = 0;
beforeEach(async () => {
  visitors = [];
  link = new LocalLink(PAGE, KEY, (visitor) => { visitors.push(visitor); });
  port = await link.open();
});
afterEach(async () => { await link.close(); });

interface Answer { readonly status: number; readonly headers: Readonly<Record<string, unknown>>; readonly body: string }
const get = async (address: string, headers: Readonly<Record<string, string>> = {}, method = 'GET'): Promise<Answer> => await new Promise((resolve, reject) => {
  request({ host: '127.0.0.1', port, path: address, method, headers }, (response) => {
    let body = '';
    response.on('data', (piece: Buffer) => { body += piece.toString(); });
    response.on('end', () => { resolve({ status: response.statusCode ?? 0, headers: response.headers, body }); });
  }).on('error', reject).end();
});

interface Knock { readonly key?: string; readonly origin?: string; readonly path?: string; readonly host?: string }
async function knock({ key = KEY, origin = `http://127.0.0.1:${port}`, path = '/letters', host }: Knock = {}): Promise<WebSocket | number> {
  return await new Promise((resolve) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`, ['gripterm', key], { origin, headers: host === undefined ? {} : { host } });
    socket.on('open', () => { resolve(socket); });
    socket.on('unexpected-response', (_request, response) => { resolve(response.statusCode ?? 0); });
    socket.on('error', () => undefined);
  });
}
async function inside(): Promise<WebSocket> {
  const socket = await knock();
  if (typeof socket === 'number') throw new Error(`turned away with ${socket}`);
  return socket;
}

describe('the page', () => {
  it('is given to anybody on this computer, with what it is allowed to do', async () => {
    const { status, headers, body } = await get('/');
    expect([status, body]).toStrictEqual([200, '<html>']);
    expect(headers).toMatchObject({ 'content-security-policy': "default-src 'none'", 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  });

  it('can be changed before it goes out, and nothing else can', async () => {
    const files = new Map([['/', { type: 'text/html', body: Buffer.from('<html>') }], ['/main.js', { type: 'text/javascript', body: Buffer.from('<html>') }]]);
    const other = new LocalLink({ ...PAGE, files, dressed: (html) => `${html}now` }, KEY, () => undefined);
    const at = await other.open();
    const textOf = async (address: string): Promise<string> => await (await fetch(`http://127.0.0.1:${at}${address}`)).text();
    expect([await textOf('/?a=1'), await textOf('/main.js')]).toStrictEqual(['<html>now', '<html>']);
    await other.close();
  });

  it.each([
    ['another file', '/../../secrets', {}, 'GET', 404],
    ['something other than reading', '/', {}, 'POST', 405],
    ['a name that somebody has pointed at this computer', '/', { host: 'evil.example:80' }, 'GET', 403],
  ])('not %s', async (_what, address, headers, method, status) => {
    expect((await get(address, headers, method)).status).toBe(status);
  });

  it('is found by its question mark or without it', async () => {
    expect((await get('/?again=1')).status).toBe(200);
  });
});

describe('who may write letters', () => {
  it('the page that has the key', async () => {
    expect(typeof await knock()).toBe('object');
    expect(visitors).toHaveLength(1);
  });

  it.each<[string, Knock]>([
    ['without the right key', { key: 'a-guess' }],
    ['from a page of somebody else', { origin: 'https://evil.example' }],
    ['by another name of this computer', { host: 'localhost:1' }],
    ['at another door', { path: '/other' }],
  ])('nobody %s', async (_who, how) => {
    expect(await knock(how)).toBe(403);
    expect(visitors).toStrictEqual([]);
  });
});

describe('somebody who was turned away', () => {
  /** Has heard the refusal, and does not leave by itself. */
  const refused = async (at: number): Promise<Socket> => await new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port: at, allowHalfOpen: true }, () => {
      socket.write(`GET /letters HTTP/1.1\r\nHost: 127.0.0.1:${at}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);
    });
    socket.on('error', () => undefined).once('end', () => { resolve(socket); }).resume();
  });

  it('and slams the door brings nothing down', async () => {
    const fell = vi.fn();
    process.on('uncaughtException', fell);
    for (let time = 0; time < 5; time += 1) (await refused(port)).resetAndDestroy();
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    process.off('uncaughtException', fell);
    expect(fell).not.toHaveBeenCalled();
    expect((await get('/')).status).toBe(200);
  });

  it('and stays in the doorway does not keep the program from ending', async () => {
    const other = new LocalLink(PAGE, KEY, () => undefined);
    const socket = await refused(await other.open());
    await expect(Promise.race([other.close().then(() => 'closed'), new Promise((resolve) => { setTimeout(resolve, 2000, 'still open'); })])).resolves.toBe('closed');
    socket.destroy();
  });
});

describe('letters', () => {
  it('go both ways', async () => {
    const socket = await inside();
    const heard: unknown[] = [];
    socket.on('message', (data) => { heard.push(JSON.parse((data as Buffer).toString())); });
    const letters: string[] = [];
    visitors[0]?.onLetter((letter) => { letters.push(letter.kind); });
    const answer: ProgramLetter = { kind: 'answer', id: '1', refused: null, opened: null };
    visitors[0]?.send(answer);
    socket.send(JSON.stringify({ v: 1, kind: 'room', size: { cols: 80, rows: 24 } }));
    await expect.poll(() => [heard, letters], SOON).toStrictEqual([[{ v: 1, ...answer }], ['room']]);
  });

  it('that nobody can read are passed over, and the next one is heard', async () => {
    const socket = await inside();
    const letters: string[] = [];
    visitors[0]?.onLetter((letter) => { letters.push(letter.kind); });
    for (const text of ['{', '{"v":9,"kind":"room"}', JSON.stringify({ v: 1, kind: 'room', size: { cols: 80, rows: 24 } })]) socket.send(text);
    await expect.poll(() => letters, SOON).toStrictEqual(['room']);
  });

  it('that are too long end the talk, not the program', async () => {
    const socket = await inside();
    let left = false;
    visitors[0]?.onLeave(() => { left = true; });
    // The text of a whole file is not too long.
    const kinds: string[] = [];
    visitors[0]?.onLetter(({ kind }) => { kinds.push(kind); });
    socket.send(JSON.stringify({ v: 1, kind: 'browse', id: 'a', folder: 'x'.repeat(5_000_000) }));
    await expect.poll(() => kinds, SOON).toStrictEqual(['browse']);
    socket.send('x'.repeat(17_000_000));
    await expect.poll(() => left, SOON).toBe(true);
    expect((await get('/')).status).toBe(200);
  });

  it('every page has a name of its own, and it is known when it leaves', async () => {
    const first = await inside();
    await inside();
    let left = false;
    visitors[0]?.onLeave(() => { left = true; });
    expect(visitors[0]?.id).not.toBe(visitors[1]?.id);
    first.close();
    await expect.poll(() => left, SOON).toBe(true);
    visitors[0]?.send({ kind: 'answer', id: '1', refused: null, opened: null });
  });
});

it('listens on this computer only', () => {
  expect(link.address).toBe(`http://127.0.0.1:${port}`);
});
