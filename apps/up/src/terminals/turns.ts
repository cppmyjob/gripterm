import { type Agent, type News, type NewsOfTurns, type Said, type Seen, type TerminalState, beginningOf, questionIn } from '@gripterm/core';

/** Nothing has moved for so long, so what is on the screen is drawn. */
const DRAWN_AFTER_MS = 100;
/** One that goes on moving is looked at all the same. */
const LONGEST_DRAWING_MS = 3000;
/** An agent may say that it rests before it has drawn its last words. By then they are there, also on a busy computer. */
const WORDS_WITHIN_MS = 5000;
/** The slowest agent has shown after 1.2 s that it works on what was sent. */
export const TAKEN_UP_WITHIN_MS = 5000;
/** What has waited for the end of a turn begins the next one at once. */
const GOES_ON_WITHIN_MS = 1000;
/** A turn that ends so soon after a question was answered, and without a word, has ended with a No. */
const REFUSED_WITHIN_MS = 10_000;
const LONG_AGO = -REFUSED_WITHIN_MS;

/** Esc and Ctrl with C. */
const STOPS: ReadonlySet<string> = new Set(['\u001B', '\u0003']);
const AT_REST: ReadonlySet<TerminalState['kind']> = new Set(['background', 'idle']);

type Over = Extract<NewsOfTurns, { kind: 'turn-over' }>;

interface Answer {
  readonly text: string;
  readonly isWhole: boolean;
}
const inOne = ({ paragraphs, isWhole }: Extract<Said, { kind: 'answer' }>): Answer => ({ text: paragraphs.join('\n'), isWhole });
/** Of a long answer only the last rows may be on the screen, and more or fewer of them the next time. */
const isTheSame = (one: Answer, other: Answer): boolean => (one.isWhole && other.isWhole ? one.text === other.text : one.text.endsWith(other.text) || other.text.endsWith(one.text));

interface Around {
  readonly agent: Pick<Agent, 'line' | 'said' | 'sends'>;
  readonly look: () => Promise<Seen>;
  /** `words` are those of the agent that go with this news. They are for the eyes of the person only. */
  readonly tell: (news: NewsOfTurns, words: string | null) => void;
  /** What it asks on its screen just now, while it waits; null when that cannot be read. */
  readonly asks: (words: string | null) => void;
}

/**
 * Watches the turns of one agent: who has begun them, how they end and with which words.
 *
 * The agent says itself when it works and when it rests. The rest is found out here, by the
 * keys of the person and by the screen.
 */
export class Turns {
  private readonly _around: Around;
  private _state: TerminalState['kind'] = 'starting';
  private _isUnderWay = false;
  private _overAt = LONG_AGO;
  /** Until then the last words of the turn that is over are looked for. Whoever has scrolled up may come down much later. */
  private _dueUntil = 0;
  /** What was told so far, while there are none. */
  private _told: 'nothing' | 'silent' | 'stopped' | null = null;
  /** What the program has said of a service that refused, as far as that was told. */
  private _refusal: string | null = null;
  /** Looks once more when words would have been drawn long ago. */
  private _silence: ReturnType<typeof setTimeout> | null = null;
  private _enteredAt = LONG_AGO;
  /** At a question, or in a list of its program. That says nothing to the agent itself. */
  private _chosenAt = LONG_AGO;
  /** Something was sent while it worked, and may begin the next turn. */
  private _hasSent = false;
  /** Something was sent before it was there, and begins its first turn. */
  private _hasSentEarly = false;
  private _isStopped = false;
  /** The person has said something in this turn, or has begun it so. */
  private _isAnswered = false;
  private _lastAnswer: Answer | null = null;
  /** No turn has begun in this conversation. An answer that stands there is an old one. */
  private _isUntouched = true;
  /** It rests, and a question with answers to choose from stands on its screen. */
  private _hasChoice = false;
  private _asked: string | null = null;
  private _movedAt = 0;
  private _timer: ReturnType<typeof setTimeout> | null = null;
  private _isGone = false;

  constructor(around: Around) {
    this._around = around;
  }

  /** Brings the news back, and of another conversation it says whether the person has gone there. */
  public hear(news: News): News {
    if (news.kind === 'state') this._become(news.state.kind);
    return news.kind === 'conversation' ? this._change(news) : news;
  }

  /** The person has pressed a key, or has pasted something. */
  public typed(text: string): void {
    if (this._state === 'waiting') { this._chosenAt = Date.now(); return; }
    if (STOPS.has(text)) this._isStopped = true;
    if (!this._around.agent.sends.includes(text)) return;
    this._enteredAt = Date.now();
    if (this._state === 'starting') this._hasSentEarly = true;
    if (this._state === 'working') void this._send();
  }

  public moved(): void {
    this._movedAt = Date.now();
    if (this._isDue() || this._hasChoice || this._state === 'waiting' || this._isNew()) this._timer ??= this._lookIn(DRAWN_AFTER_MS, Date.now());
  }

  public stop(): void {
    this._isGone = true;
    clearTimeout(this._timer ?? undefined);
    clearTimeout(this._silence ?? undefined);
  }

  /** Another conversation has an old answer of its own. Whoever has gone there waits for no words of the one before. */
  private _change(news: Extract<News, { kind: 'conversation' }>): News {
    const byThePerson = Date.now() - Math.max(this._enteredAt, this._chosenAt) < TAKEN_UP_WITHIN_MS;
    this._lastAnswer = null;
    this._isUntouched = true;
    if (byThePerson) this._dueUntil = 0;
    this.moved();
    return byThePerson ? { ...news, byThePerson } : news;
  }

  private _isDue(): boolean {
    return Date.now() < this._dueUntil;
  }

  /** It may take a while to draw what was said before. */
  private _isNew(): boolean {
    return this._isUntouched && AT_REST.has(this._state);
  }

  private _become(state: TerminalState['kind']): void {
    const before = this._state;
    this._state = state;
    if (before === 'waiting' && state !== 'waiting') this._ask(null);
    if (AT_REST.has(state) && this._hasSentEarly) this._arrive();
    if (state === 'working') this._begin();
    else if (this._isUnderWay && AT_REST.has(state)) this._end();
    this.moved();
  }

  /** What was sent before it was there is on its way from now on. */
  private _arrive(): void {
    this._enteredAt = Date.now();
    this._hasSentEarly = false;
  }

  private _begin(): void {
    const now = Date.now();
    this._dueUntil = 0;
    this._isUntouched = false;
    if (!this._isUnderWay) this._isAnswered = false;
    // It cannot work while that question stands there.
    if (this._hasChoice) this._takeAnswer();
    if (this._isUnderWay) return;
    if (this._hasSentEarly || now - this._enteredAt < TAKEN_UP_WITHIN_MS || (this._hasSent && now - this._overAt < GOES_ON_WITHIN_MS)) this._takeAnswer();
    this._isUnderWay = true;
    this._hasSent = false;
    this._hasSentEarly = false;
    this._isStopped = false;
  }

  private _end(): void {
    this._isUnderWay = false;
    this._overAt = Date.now();
    this._dueUntil = Infinity;
    this._told = null;
    this._refusal = null;
    clearTimeout(this._silence ?? undefined);
    this._silence = setTimeout(() => { this.moved(); }, WORDS_WITHIN_MS);
  }

  private _takeAnswer(): void {
    this._hasChoice = false;
    this._isAnswered = true;
    this._around.tell({ kind: 'answered' }, null);
  }

  /** While it works only words are for the agent. What begins with a slash is for its program. */
  private async _send(): Promise<void> {
    const line = this._around.agent.line(await this._around.look()) ?? '';
    if (this._isGone || line === '' || line.startsWith('/')) return;
    this._hasSent = true;
    this._takeAnswer();
  }

  private _lookIn(ms: number, since: number): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      const now = Date.now();
      const left = DRAWN_AFTER_MS - (now - this._movedAt);
      this._timer = left > 0 && now - since < LONGEST_DRAWING_MS ? this._lookIn(left, since) : null;
      if (this._timer === null) void this._read();
    }, ms);
  }

  private async _read(): Promise<void> {
    const said = this._around.agent.said(await this._around.look());
    if (this._isGone) return;
    if (this._state === 'waiting') this._ask(said?.kind === 'choice' ? beginningOf([said.words]) : null);
    else if (this._isDue()) this._judge(said);
    else if (said !== null) this._readAtRest(said);
  }

  /** Nothing new is to be found. The person may have said No to a question, and an old answer may stand there. */
  private _readAtRest(said: Said): void {
    if (this._hasChoice && said.kind !== 'choice') {
      this._hasChoice = false;
      this._around.tell({ kind: 'question-gone' }, null);
    } else if (this._isNew() && said.kind === 'answer') this._lastAnswer = inOne(said);
  }

  private _ask(words: string | null): void {
    if (words === this._asked) return;
    this._asked = words;
    this._around.asks(words);
  }

  private _judge(said: Said | null): void {
    switch (said?.kind) {
      case 'answer': this._judgeAnswer(said); break;
      case 'choice': this._hasChoice = true; this._tellOver('question', beginningOf([said.words])); break;
      case 'shortened': this._tellOver('shortened'); break;
      case 'nothing': this._judgeNothing(false, said.refusal); break;
      case undefined: this._judgeNothing(true); break;
    }
  }

  /** The answer before still stands there when somebody has stopped it before its first word, or when it has begun by itself and had nothing to say. */
  private _judgeAnswer(said: Extract<Said, { kind: 'answer' }>): void {
    const { paragraphs, isWhole } = said;
    const now = inOne(said);
    if (this._lastAnswer !== null && isTheSame(this._lastAnswer, now) && (this._isStopped || !this._isAnswered)) { this._judgeNothing(false); return; }
    this._lastAnswer = now;
    const question = questionIn(paragraphs);
    if (question !== null) this._tellOver('question', question);
    else this._tellOver('words', isWhole ? beginningOf(paragraphs) : null);
  }

  /** There may be some later: the drawing takes a while, or somebody has scrolled up. It is told all the same, once. */
  private _judgeNothing(isHidden: boolean, refusal = this._refusal): void {
    const how = isHidden ? 'nothing' : this._howWithoutWords(refusal !== null);
    // What was stopped has left an old answer on the screen, and that may be drawn anew at any time.
    if (how === 'stopped') this._dueUntil = this._overAt + WORDS_WITHIN_MS;
    // It is certain once, also when somebody has scrolled up since. Only what the program says of a refusal is more certain than that.
    if (refusal === this._refusal && (this._told === 'stopped' || this._told === 'silent' || this._told === how)) return;
    this._told = how;
    this._refusal = refusal;
    this._around.tell({ kind: 'turn-over', how, at: this._overAt }, refusal === null ? null : beginningOf([refusal]));
  }

  private _howWithoutWords(isRefused: boolean): 'nothing' | 'silent' | 'stopped' {
    if (!isRefused && (this._isStopped || this._overAt - this._chosenAt < REFUSED_WITHIN_MS)) return 'stopped';
    return Date.now() - this._overAt < WORDS_WITHIN_MS ? 'nothing' : 'silent';
  }

  private _tellOver(how: Over['how'], words: string | null = null): void {
    this._dueUntil = 0;
    this._around.tell({ kind: 'turn-over', how, at: this._overAt }, words);
  }
}
