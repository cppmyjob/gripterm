import type { News, Seen } from '@gripterm/core';
import type { ScreenPart, Size } from '@gripterm/protocol';
import type { Program } from '../programs/ask';
import { Commands } from './commands';
import { Feed } from './feed';
import { LineReader } from './line-reader';
import { NameReader } from './name-reader';
import { type Following, Run, type Start } from './run';
import { type Look, Screen } from './screen';
import { TAKEN_UP_WITHIN_MS, Turns } from './turns';

type Send = (part: ScreenPart) => void;

/** Who writes there. What Gripterm says itself begins no turn of the person, and is no message of theirs. */
type By = 'gripterm' | 'person';

/** What a terminal puts around a text that is pasted. */
const PASTE = { begins: '\u001B[200~', ends: '\u001B[201~' };
/** What the key sends when nothing is held with it. */
const ENTER = '\r';
/** A terminal tells its program by itself whether somebody looks at it. That is no key. */
const IS_LOOKED_AT: ReadonlySet<string> = new Set(['\u001B[I', '\u001B[O']);

interface Options {
  readonly size: Size;
  readonly windowsBuild: number | null;
  /** Left out where nobody tells a program which colours its terminal has. */
  readonly look?: Look;
  readonly start: Start;
  /** `words` are those of the agent that go with this news. They are for the eyes of the person only. */
  readonly learn: (news: News, words?: string | null) => void;
  /** What the agent asks on its screen just now, while it waits. */
  readonly asks: (words: string | null) => void;
  /** The agent has this command now: the person has given it, or whoever has written its first words. */
  readonly gave: (command: string, isFirst: boolean) => void;
  /** What stands on the screen that may be the name of a file, while an agent works or asks. */
  readonly named: (words: readonly string[]) => void;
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
  private _line: LineReader | null = null;
  private _turns: Turns | null = null;
  private _commands: Commands | null = null;
  private readonly _names: NameReader;
  /** What was put into the line of the agent the last, as long as nothing was typed behind it. */
  private _pasted: string | null = null;
  /** When the person has pressed a key here. */
  private _keyAt = -TAKEN_UP_WITHIN_MS;

  constructor(options: Options) {
    this._options = options;
    this._size = options.size;
    this._screen = this._newScreen();
    this._names = new NameReader((most) => this._screen.lines(most), options.named);
  }

  /** The person writes here, or has sent something a moment ago: the agent may still look as if it had nothing to do. */
  public get isInUse(): boolean {
    return this.quietMs < TAKEN_UP_WITHIN_MS;
  }

  /** So long ago they have pressed a key here, or have moved the mouse and the agent has heard of it. */
  public get quietMs(): number {
    return Date.now() - this._keyAt;
  }

  /** Starts a program here, on a clean screen. Whoever is looking sees the new one from its first word. */
  public run(program: Program, following: Following): void {
    this._run?.stop();
    this._line?.stop();
    this._turns?.stop();
    this._commands?.stop();
    this._screen.dispose();
    this._screen = this._newScreen();
    const { reads } = following;
    const look = async (): Promise<Seen> => await this.look();
    const line = new LineReader(async () => reads.line(await look()), (isBegun) => { this._options.learn({ kind: 'line', isBegun }); });
    const turns = new Turns({ agent: reads, look, tell: this._options.learn, asks: this._options.asks });
    const commands = new Commands({ agent: reads, look, gave: this._options.gave, learn: this._options.learn });
    this._line = line;
    this._turns = turns;
    this._commands = commands;
    if (following.words !== undefined) void commands.starts(following.words);
    this._screen.onLink((address) => { this._names.link(address); });
    for (const [page, { send }] of this._viewers) this._look(page, send);
    this._run = new Run(program, {
      ...following,
      start: this._options.start,
      learn: (news) => {
        this._names.hear(news);
        commands.hear(news);
        const now = turns.hear(news);
        if (now !== null) this._options.learn(now);
      },
      size: this._size,
      screen: this._screen,
      hasItsLine: async () => reads.line(await look()) !== null,
      more: (piece) => {
        for (const { feed } of this._viewers.values()) feed.more(piece);
        this._names.moved();
        line.moved();
        turns.moved();
        commands.moved();
      },
    });
  }

  public type(text: string, by: By = 'person'): void {
    const isAKey = by === 'person' && !IS_LOOKED_AT.has(text);
    // Before the program hears of it: it may answer at once.
    if (isAKey) this._turns?.typed(text);
    if (text === ENTER) this._enters(by);
    else if (isAKey) this._commands?.typed(text);
    this._pasted = null;
    this._run?.type(text);
    if (isAKey) this._follow(text);
  }

  public paste(text: string, by: By = 'person'): void {
    this.type(this._screen.knowsPastes ? `${PASTE.begins}${text}${PASTE.ends}` : text, by);
    this._pasted = text;
  }

  /** Something that nobody types is sent to the agent. So the turn it begins is none of the person, and what it does now is looked at soon. */
  public called(): void {
    this._turns?.called();
    this._run?.touched();
  }

  /** What stands on the screen now. */
  public async look(): Promise<Seen> {
    return await new Promise((resolve) => { this._screen.look(resolve); });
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
    this._names.stop();
    this._line?.stop();
    this._turns?.stop();
    this._commands?.stop();
    this._run?.stop();
    for (const page of [...this._viewers.keys()]) this.unwatch(page);
    this._screen.dispose();
  }

  /** With what was put there from elsewhere in the window, or with what the person has written there. */
  private _enters(by: By): void {
    if (by === 'gripterm') this._turns?.called();
    if (this._pasted !== null) this._commands?.sends(this._pasted, by === 'gripterm');
    else if (by === 'person') this._commands?.typed(ENTER);
  }

  private _follow(key: string): void {
    this._keyAt = Date.now();
    if (key === ENTER) this._line?.sent();
    else this._line?.typed();
  }

  private _look(page: string, send: Send): void {
    this._viewers.get(page)?.feed.stop();
    this._viewers.set(page, { send, feed: new Feed(this._screen, send) });
  }

  private _newScreen(): Screen {
    return new Screen(this._size, this._options.windowsBuild, this._options.look);
  }
}
