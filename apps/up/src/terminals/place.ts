import type { News } from '@gripterm/core';
import type { ScreenPart, Size } from '@gripterm/protocol';
import type { Program } from '../programs/ask';
import { Feed } from './feed';
import { type Following, Run, type Start } from './run';
import { Screen } from './screen';

type Send = (part: ScreenPart) => void;

interface Options {
  readonly size: Size;
  readonly windowsBuild: number | null;
  readonly start: Start;
  readonly learn: (news: News) => void;
}

/**
 * Where a terminal of the list lives. Programs come and go in it; its screen and
 * those who look at it stay.
 */
export class Place {
  private readonly _options: Options;
  private readonly _viewers = new Map<string, { readonly send: Send; readonly feed: Feed }>();
  private _size: Size;
  private _screen: Screen;
  private _run: Run | null = null;

  constructor(options: Options) {
    this._options = options;
    this._size = options.size;
    this._screen = this._newScreen();
  }

  /** Starts a program here, on a clean screen. Whoever is looking sees the new one from its first word. */
  public run(program: Program, following: Following): void {
    this._run?.stop();
    this._screen.dispose();
    this._screen = this._newScreen();
    for (const [page, { send }] of this._viewers) this._look(page, send);
    this._run = new Run(program, {
      ...following,
      start: this._options.start,
      learn: this._options.learn,
      size: this._size,
      screen: this._screen,
      more: (piece) => { for (const { feed } of this._viewers.values()) feed.more(piece); },
    });
  }

  public type(text: string): void {
    this._run?.type(text);
  }

  public resize(size: Size): void {
    if (size.cols === this._size.cols && size.rows === this._size.rows) return;
    this._size = size;
    this._run?.resize(size);
    this._screen.resize(size);
    for (const { feed } of this._viewers.values()) feed.size(size);
  }

  public watch(page: string, send: Send): void {
    if (!this._viewers.has(page)) this._look(page, send);
  }

  public unwatch(page: string): void {
    this._viewers.get(page)?.feed.stop();
    this._viewers.delete(page);
  }

  public seen(page: string, chars: number): void {
    this._viewers.get(page)?.feed.seen(chars);
  }

  /** Ends the program, if there is one, and everything around it. Nothing is told any more. */
  public close(): void {
    this._run?.stop();
    for (const page of [...this._viewers.keys()]) this.unwatch(page);
    this._screen.dispose();
  }

  private _look(page: string, send: Send): void {
    this._viewers.get(page)?.feed.stop();
    this._viewers.set(page, { send, feed: new Feed(this._screen, send) });
  }

  private _newScreen(): Screen {
    return new Screen(this._size, this._options.windowsBuild);
  }
}
