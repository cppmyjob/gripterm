import { type Signal, signal } from '@angular/core';
import { type PageLetter, type ProgramLetter, readProgramLetter, writeLetter } from '@gripterm/protocol';
import type { Connection } from './connection';

const KEY = 'gripterm-key';
const AGAIN_AFTER_MS = 500;

/** The key comes after # and is taken out of the address at once. A reload finds it in the memory of this one window. */
function takeKey(): string {
  const brought = location.hash.slice(1);
  if (brought !== '') {
    sessionStorage.setItem(KEY, brought);
    history.replaceState(null, '', location.pathname);
  }
  return sessionStorage.getItem(KEY) ?? '';
}

/** To the program that opened this window. */
export class DirectConnection implements Connection {
  public readonly open: Signal<boolean>;

  private readonly _open = signal(false);
  private readonly _key = takeKey();
  private readonly _listeners: ((letter: ProgramLetter) => void)[] = [];
  private _socket: WebSocket;

  constructor() {
    this.open = this._open.asReadonly();
    this._socket = this._call();
  }

  public send(letter: PageLetter): void {
    if (this._open()) this._socket.send(writeLetter(letter));
  }

  public onLetter(listener: (letter: ProgramLetter) => void): void {
    this._listeners.push(listener);
  }

  private _call(): WebSocket {
    const socket = new WebSocket(`ws://${location.host}/letters`, ['gripterm', this._key]);
    socket.addEventListener('open', () => { this._open.set(true); });
    socket.addEventListener('message', ({ data }: MessageEvent<string>) => {
      const reading = readProgramLetter(data);
      if (reading.ok) for (const listener of this._listeners) listener(reading.letter);
    });
    socket.addEventListener('close', () => {
      this._open.set(false);
      setTimeout(() => { this._socket = this._call(); }, AGAIN_AFTER_MS);
    });
    return socket;
  }
}
