import type { AgentNews, Ask, Launch, News } from '@gripterm/core';
import type { Size } from '@gripterm/protocol';
import type { Program } from '../programs/ask';
import type { Reads } from '../programs/prepare';
import { Flow } from '../watch/flow';
import { StartQuestion } from '../watch/start-question';
import type { Hears, KeptProgram } from './kept-program';
import { Pieces } from './pieces';
import type { Screen } from './screen';

export type Start = (program: Program, size: Size, hears: Hears) => Pick<KeptProgram, 'hold' | 'resize' | 'stop' | 'write'>;

/** How to know what the agent in this program is doing. */
export interface Following {
  readonly follow: Launch['follow'];
  readonly ask: Ask;
  readonly reads: Reads;
  /** What the agent was told to begin with at its start. Left out when that was nothing. */
  readonly words?: string;
}

/** So much output may wait for the screen. Far beyond what a program prints for a person to read. */
const MOST_UNREAD = 2_000_000;
const READ_AGAIN = 200_000;

interface Around extends Omit<Following, 'reads'> {
  readonly start: Start;
  readonly size: Size;
  readonly screen: Screen;
  /** The line to write in is to be seen on the screen. */
  readonly hasItsLine: () => Promise<boolean>;
  readonly learn: (news: News) => void;
  /** The next whole piece of the stream. */
  readonly more: (piece: string) => void;
}

/** One program from its start to its end, and everything that watches it meanwhile. */
export class Run {
  private readonly _around: Around;
  private readonly _program: ReturnType<Start>;
  private readonly _pieces = new Pieces();
  private readonly _flow = new Flow();
  private readonly _question: StartQuestion;
  private readonly _typed: (() => void)[] = [];
  private _stopFollowing: (() => void) | null = null;
  private _held = false;
  private _over = false;

  constructor(program: Program, around: Around) {
    this._around = around;
    this._question = new StartQuestion(this._flow, () => around.screen.shows, () => { this._say({ kind: 'state', state: { kind: 'waiting', about: 'asks something before it starts' } }); }, around.hasItsLine);
    around.screen.onAnswer((text) => { if (!this._over) this._program.write(text); });
    around.screen.onRead((left) => { this._letGo(left); });
    this._program = around.start(program, around.size, {
      started: (pid) => { this._follow(pid); },
      text: (text) => { this._hear(text); },
      ended: (code, why) => { this._end({ kind: 'ended', code, why }); },
    });
  }

  public type(text: string): void {
    if (this._over) return;
    this._program.write(text);
    this.touched();
  }

  /** Somebody has done something that it may answer to. */
  public touched(): void {
    for (const listener of this._typed) listener();
  }

  public resize(size: Size): void {
    if (!this._over) this._program.resize(size);
  }

  public stop(): void {
    if (this._over) return;
    this._end(null);
    this._program.stop();
  }

  private _follow(pid: number): void {
    const { follow, ask, screen } = this._around;
    this._stopFollowing = follow({
      pid,
      ask,
      onTitle: (listener) => { screen.onTitle(listener); },
      onFlow: (listener) => { this._flow.onChange(listener); },
      onTyped: (listener) => { this._typed.push(listener); },
    }, (news) => {
      if (news.kind === 'state') this._question.answered();
      this._say(news);
    });
  }

  private _hear(text: string): void {
    if (this._over) return;
    this._flow.moved();
    const piece = this._pieces.push(text);
    if (piece === '') return;
    this._around.screen.feed(piece);
    this._around.more(piece);
    if (this._held || this._around.screen.unread <= MOST_UNREAD) return;
    this._held = true;
    this._program.hold(true);
  }

  private _letGo(left: number): void {
    if (!this._held || this._over || left > READ_AGAIN) return;
    this._held = false;
    this._program.hold(false);
  }

  private _say(news: AgentNews): void {
    if (!this._over) this._around.learn(news);
  }

  private _end(news: News | null): void {
    if (this._over) return;
    this._over = true;
    this._question.answered();
    this._flow.stop();
    this._stopFollowing?.();
    if (news !== null) this._around.learn(news);
  }
}
