import { type Agent, type News, type Seen, commandOf } from '@gripterm/core';
import { Refusals } from './refusals';

const EVERY_MS = 50;
/** A busy computer takes its time until a text has left the line. */
const LEAVES_WITHIN_MS = 20_000;
/** So long an agent may take until it works on what has left its line. The slowest has taken 1.2 s, and a busy computer may take many times that. Whatever begins by itself in half a minute has hardly to do with a command of the same name. */
const BEGINS_WITHIN_MS = 30_000;
/** It may look for a moment as if it worked on a command, and only then say that it knows none of that name. */
const REFUSES_WITHIN_MS = 3000;
/** An agent that draws may hide its line for a moment. */
const TWICE = 2;
const DRAWN_AFTER_MS = 100;
/** A text, and no key that does something to what stands in the line. */
const PLAIN = /^\P{Cc}*$/u;

interface Around {
  readonly agent: Pick<Agent, 'line' | 'refuses' | 'sends' | 'sent'>;
  readonly look: () => Promise<Seen>;
  /** The agent has this command now. `isFirst` when it was given at the start of its program or is what it is to begin with. */
  readonly gave: (command: string, isFirst: boolean) => void;
  readonly learn: (news: Extract<News, { kind: 'unknown-command' }>) => void;
}

/** What was given to an agent. */
interface Given {
  readonly command: string;
  readonly isFirst: boolean;
}

/** Who has given it: the one who has opened the terminal with it, or the person from elsewhere in the window or there. */
interface From extends Pick<Given, 'isFirst'> {
  readonly isFromElsewhere: boolean;
}

/** What somebody has chosen from the list of its program is seen as a whole only in the conversation. That may show older words still, and then the line has all there is. */
const wholeOf = (line: string, before: string | null, after: string | null): string => (after !== null && (after !== before || after.startsWith(line.trim())) ? after : line);

/**
 * The commands an agent is given: typed or chosen in its terminal, sent from a card, or given at
 * its start. One that is at rest has a command when it begins to work with it, and its program may
 * say instead that it knows none of that name. One that is at work has it as soon as it has left
 * the line. Nothing but the command itself goes any further: what was said with it is nobody's
 * business.
 */
export class Commands {
  private readonly _around: Around;
  private readonly _refusals: Refusals;
  private _isAtWork = false;
  /** Each command that is sent begins another watch of the line, and a key that changes the line ends it. */
  private _watch = 0;
  /** So the person has written on since. */
  private _since = '';
  /** It has left the line of an agent at rest, and until then that has to begin with it. */
  private _gone: Given & { readonly until: number } | null = null;
  /** Sent from elsewhere in the window: there the person has to hear when nobody knows it. */
  private _isFromElsewhere = false;
  private _timer: ReturnType<typeof setTimeout> | null = null;
  /** Until then it may still be refused what it works on. */
  private _forgets: ReturnType<typeof setTimeout> | undefined;
  private _isOver = false;

  constructor(around: Around) {
    this._around = around;
    this._refusals = new Refusals(around.agent.refuses);
  }

  /** These words its program was started with. It may ask something first, for as long as it likes. */
  public async starts(words: string): Promise<void> {
    this._isFromElsewhere = true;
    const command = commandOf(words);
    this._gone = command === '' ? null : { command, isFirst: true, until: Infinity };
    this._refusals.sends(words, await this._around.look());
    this.moved();
  }

  /** These words were put into its line from elsewhere a moment ago, and Enter is pressed now. */
  public sends(words: string, isFirst: boolean): void {
    this._enters(() => words, { isFirst, isFromElsewhere: true });
  }

  /** The person has pressed a key, and its program hears of it only after this. */
  public typed(text: string): void {
    const { agent } = this._around;
    if (agent.sends.includes(text)) this._enters((seen) => agent.line(seen) ?? '', { isFirst: false, isFromElsewhere: false });
    else if (PLAIN.test(text)) this._since += text;
    else this._watch += 1;
  }

  /** Its screen is another one now. */
  public moved(): void {
    if (this._refusals.isDue) this._timer ??= setTimeout(() => { void this._read(); }, DRAWN_AFTER_MS);
  }

  /** Before anybody else hears that it works. */
  public hear(news: News): void {
    if (news.kind !== 'state') return;
    const wasAtWork = this._isAtWork;
    this._isAtWork = news.state.kind === 'working';
    if (!this._isAtWork || wasAtWork) return;
    const gone = this._gone;
    this._gone = null;
    clearTimeout(this._forgets);
    this._forgets = setTimeout(() => { this._refusals.forget(); }, REFUSES_WITHIN_MS);
    if (gone !== null && Date.now() < gone.until) this._around.gave(gone.command, gone.isFirst);
  }

  public stop(): void {
    this._isOver = true;
    clearTimeout(this._timer ?? undefined);
    clearTimeout(this._forgets);
  }

  /** What is written from now on comes after that, and any other key may change what stands there. */
  private _enters(lineIn: (seen: Seen) => string, from: From): void {
    const before = this._watch;
    this._since = '';
    void this._around.look().then(async (seen) => { if (before === this._watch) await this._follow(lineIn(seen), from, seen); });
  }

  private async _follow(line: string, { isFirst, isFromElsewhere }: From, seen: Seen): Promise<void> {
    const { agent } = this._around;
    if (commandOf(line) === '') return;
    this._watch += 1;
    [this._gone, this._isFromElsewhere] = [null, isFromElsewhere];
    clearTimeout(this._forgets);
    this._refusals.sends(line, seen);
    this.moved();
    const after = await this._leaves(this._watch);
    if (after !== null) this._goes({ command: commandOf(wholeOf(line, agent.sent?.(seen) ?? null, agent.sent?.(after) ?? null)), isFirst });
  }

  /** What its line looks like when the command has left it; null when it does not, or when nobody knows any more what became of it. */
  private async _leaves(mine: number): Promise<Seen | null> {
    let times = 0;
    for (const began = Date.now(); Date.now() - began < LEAVES_WITHIN_MS;) {
      await new Promise((resolve) => { setTimeout(resolve, EVERY_MS); });
      const seen = await this._around.look();
      if (this._isOver || mine !== this._watch) return null;
      times = this._isGone(this._around.agent.line(seen)) ? times + 1 : 0;
      if (times === TWICE) return seen;
    }
    return null;
  }

  /** Nothing stands there, or only what was written since. */
  private _isGone(line: string | null): boolean {
    return line !== null && this._since.trim().startsWith(line);
  }

  /** An agent at work hears it when it comes to it, and the person has said it now. */
  private _goes(given: Given): void {
    if (this._isAtWork) this._around.gave(given.command, given.isFirst);
    else this._gone = { ...given, until: Date.now() + BEGINS_WITHIN_MS };
  }

  private async _read(): Promise<void> {
    // What comes from now on is not in this look any more, so there is another one for that.
    this._timer = null;
    const words = this._refusals.in(await this._around.look());
    if (words === null || this._isOver) return;
    this._watch += 1;
    this._gone = null;
    if (this._isFromElsewhere) this._around.learn({ kind: 'unknown-command', words });
  }
}
