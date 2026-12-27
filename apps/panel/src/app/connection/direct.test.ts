import type { PageLetter, ProgramLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectConnection } from './direct';

/** A socket whose other end is the test. */
class PretendSocket {
  public static all: PretendSocket[] = [];
  public readyState = 0;
  public readonly sent: string[] = [];
  public readonly url: string;
  public readonly words: readonly string[];
  private readonly _listeners = new Map<string, ((event: { readonly data?: string }) => void)[]>();

  constructor(url: string, words: readonly string[]) {
    this.url = url;
    this.words = words;
    PretendSocket.all.push(this);
  }

  public addEventListener(name: string, listener: (event: { readonly data?: string }) => void): void {
    this._listeners.set(name, [...this._listeners.get(name) ?? [], listener]);
  }

  public send(text: string): void { this.sent.push(text); }
  public say(name: string, data?: string): void {
    this.readyState = name === 'open' ? 1 : name === 'close' ? 3 : this.readyState;
    for (const listener of this._listeners.get(name) ?? []) listener(data === undefined ? {} : { data });
  }
}

const last = (): PretendSocket => {
  const socket = PretendSocket.all.at(-1);
  if (socket === undefined) throw new Error('nobody called');
  return socket;
};
const ROOM: PageLetter = { kind: 'room', size: { cols: 80, rows: 24 } };

beforeEach(() => {
  vi.useFakeTimers();
  PretendSocket.all = [];
  vi.stubGlobal('WebSocket', Object.assign(PretendSocket, { OPEN: 1 }));
  sessionStorage.clear();
  history.replaceState(null, '', '/#the-key');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the way to the program on this computer', () => {
  it('shows the key once and takes it out of the address', () => {
    const connection = new DirectConnection();
    expect(last().words).toStrictEqual(['gripterm', 'the-key']);
    expect(last().url).toBe(`ws://${location.host}/letters`);
    expect(location.hash).toBe('');
    expect(connection.open()).toBe(false);
  });

  it('still has the key after a reload', () => {
    expect(new DirectConnection().open()).toBe(false);
    expect(new DirectConnection().open()).toBe(false);
    expect(last().words).toStrictEqual(['gripterm', 'the-key']);
  });

  it('carries letters both ways', () => {
    const connection = new DirectConnection();
    const heard: ProgramLetter[] = [];
    connection.onLetter((letter) => { heard.push(letter); });
    last().say('open');
    expect(connection.open()).toBe(true);
    connection.send(ROOM);
    last().say('message', '{"v":1,"kind":"answer","id":"1","refused":null,"opened":null}');
    last().say('message', 'not a letter');
    expect(last().sent.map((text) => JSON.parse(text) as unknown)).toStrictEqual([{ v: 1, ...ROOM }]);
    expect(heard).toStrictEqual([{ kind: 'answer', id: '1', refused: null, opened: null }]);
  });

  it('keeps nothing for later: what was written into a closed door is lost', () => {
    new DirectConnection().send(ROOM);
    expect(last().sent).toStrictEqual([]);
  });

  it('calls again and again when the program does not answer', () => {
    const connection = new DirectConnection();
    last().say('open');
    last().say('close');
    expect(connection.open()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(PretendSocket.all).toHaveLength(2);
    last().say('close');
    vi.advanceTimersByTime(1000);
    last().say('open');
    expect([PretendSocket.all.length, connection.open()]).toStrictEqual([3, true]);
  });
});
