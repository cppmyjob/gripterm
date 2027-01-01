import { type Agent, type News, type Said, type Seen, type TerminalState, beginningOf } from '@gripterm/core';
import { Ending, WORDS_WITHIN_MS } from './ending';
import { Refusals } from './refusals';

/** Nothing has moved for so long, so what is on the screen is drawn. */
const DRAWN_AFTER_MS = 100;
/** One that goes on moving is looked at all the same. A question is drawn at once, also below a picture that never rests. */
const LONGEST_DRAWING_MS = { words: 3000, question: 300 };
/** While an old conversation is drawn a part of it may look like a question. */
const SURELY_ASKS_AFTER_MS = 500;
/** The slowest agent has shown after 1.2 s that it works on what was sent. */
export const TAKEN_UP_WITHIN_MS = 5000;
/** What has waited for the end of a turn begins the next one at once. */
const GOES_ON_WITHIN_MS = 1000;
/** A turn that ends so soon after a question was answered, and without a word, has ended with a No. */
const REFUSED_WITHIN_MS = 10_000;
const LONG_AGO = -REFUSED_WITHIN_MS;
/** With so many letters somebody says something, and does not only choose. */
const A_WORD = 3;
/** A key without a sign of its own, and what stands around a pasted text. */
// eslint-disable-next-line no-control-regex -- that is what all of them begin with
const NO_SIGNS = /\u001B(?:\[[\x30-\x3F]*[\x20-\x2F]*[\x40-\x7E]|O.)/gu;
const signsIn = (text: string): string => text.replaceAll(NO_SIGNS, '');
const lettersIn = (text: string): number => signsIn(text).match(/\p{L}/gu)?.length ?? 0;

/** Esc and Ctrl with C. */
const STOPS: ReadonlySet<string> = new Set(['\u001B', '\u0003']);
/** An answer is chosen by its number or its letter. With the arrows somebody only looks around. */
const CHOOSES = /[\p{L}\p{N}]/u;
const AT_REST: ReadonlySet<TerminalState['kind']> = new Set(['background', 'idle']);
/** It may ask something there: whether it may work in this folder, before it is there at all, or whether it may run a command. */
const MAY_ASK: ReadonlySet<TerminalState['kind']> = new Set(['starting', 'waiting']);

interface Around {
  readonly agent: Pick<Agent, 'line' | 'refuses' | 'said' | 'sends'>;
  readonly look: () => Promise<Seen>;
  /** `words` are those of the agent that go with this news. They are for the eyes of the person only. */
  readonly tell: (news: News, words: string | null) => void;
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
  private readonly _ending: Ending;
  private readonly _refusals: Refusals;
  private _state: TerminalState['kind'] = 'starting';
  /** It has worked or rested. Until then it may only ask something. */
  private _isThere = false;
  private _isUnderWay = false;
  /** That it rests, until the end of its turn was looked at. What came of it is told first, so nobody hears in between that the agent is free. */
  private _held: News | null = null;
  private _overAt = LONG_AGO;
  /** Looks once more when words would have been drawn long ago. */
  private _silence: ReturnType<typeof setTimeout> | null = null;
  /** Until it is certain that its program asks something before it is there. */
  private _doubt: ReturnType<typeof setTimeout> | null = null;
  private _enteredAt = LONG_AGO;
  /** At a question, or in a list of its program. That says nothing to the agent itself. */
  private _chosenAt = LONG_AGO;
  private _isStopped = false;
  /** Something was sent while it worked, and may begin the next turn. */
  private _hasSent = false;
  /** Something was sent before it was there, and begins its first turn. */
  private _hasSentEarly = false;
  /** The person has said something in this turn, or has begun it so. */
  private _isAnswered = false;
  /** Gripterm has sent something to it, and that has begun this turn. */
  private _calledAt = LONG_AGO;
  private _isCalled = false;
  /** So many letters they have written into a question. */
  private _spelled = 0;
  /** No turn has begun in this conversation. An answer that stands there is an old one. */
  private _isUntouched = true;
  /** It rests, and a question with answers to choose from stands on its screen. */
  private _hasChoice = false;
  private _asked: string | null = null;
  /** The last question of this wait, also when nobody can see it just now. */
  private _askedLast: string | null = null;
  /** The person has pressed something that may have answered it. */
  private _isChosen = false;
  /** The agent itself has asked that, and not its program. Whoever chooses an answer there takes part in the work. */
  private _isAskedByTheAgent = false;
  /** The last key of the person was pressed at a question, before the agent was there. */
  private _answeredEarlyAt = LONG_AGO;
  private _movedAt = 0;
  private _timer: ReturnType<typeof setTimeout> | null = null;
  private _isGone = false;

  constructor(around: Around) {
    this._around = around;
    this._refusals = new Refusals(around.agent.refuses);
    this._ending = new Ending((news, words) => {
      around.tell(news, words);
      this._release();
    });
  }

  /**
   * What is to be told now. That a turn is over is told a little later, when its end was looked
   * at: until then the list could only say that the agent is free. Of another conversation it
   * is told whether the person has gone there, and of the end whether they have said No to what
   * the program asks before the agent is there.
   */
  public hear(news: News): News | null {
    if (news.kind === 'state' || news.kind === 'conversation' || news.kind === 'ended') this._release();
    switch (news.kind) {
      case 'state': return this._hearState(news);
      case 'conversation': return this._change(news);
      case 'ended': return Date.now() - this._answeredEarlyAt < TAKEN_UP_WITHIN_MS ? { ...news, isRefused: true } : news;
      default: return news;
    }
  }

  /** The person has pressed a key, or has pasted something. */
  public typed(text: string): void {
    if (!this._isThere) void this._answerEarly(text);
    if (this._state === 'waiting') { this._choose(text); return; }
    if (STOPS.has(text)) this._isStopped = true;
    if (!this._around.agent.sends.includes(text)) return;
    this._enteredAt = Date.now();
    if (this._state === 'starting') this._hasSentEarly = true;
    if (this._state === 'working') void this._send();
  }

  /** Gripterm itself has sent something. */
  public called(): void {
    this._calledAt = Date.now();
  }

  /** These words go to it now, sent from a card or given at its start. A command that it does not know begins no turn, and only its screen says so. */
  public async sends(words: string): Promise<void> {
    this._refusals.sends(words, await this._around.look());
    this.moved();
  }

  public moved(): void {
    this._movedAt = Date.now();
    if (this._refusals.isDue || this._ending.isDue || this._hasChoice || MAY_ASK.has(this._state) || this._isNew()) this._timer ??= this._lookIn(DRAWN_AFTER_MS, Date.now());
  }

  public stop(): void {
    this._isGone = true;
    clearTimeout(this._timer ?? undefined);
    clearTimeout(this._silence ?? undefined);
    clearTimeout(this._doubt ?? undefined);
  }

  /** One may also write into a question, and then it is a word to the agent. */
  private _choose(text: string): void {
    this._chosenAt = Date.now();
    this._isChosen ||= STOPS.has(text) || this._around.agent.sends.includes(text) || CHOOSES.test(signsIn(text));
    if (this._isAskedByTheAgent) this._around.tell({ kind: 'took-part' }, null);
    if (!this._around.agent.sends.includes(text)) { this._spelled += lettersIn(text); return; }
    if (this._spelled >= A_WORD && this._isThere) this._takeAnswer();
    this._spelled = 0;
  }

  /** What stands on the screen at this very moment is what the key answers, and nobody may have looked at it yet. Enter behind the answer says nothing more. */
  private async _answerEarly(text: string): Promise<void> {
    const now = Date.now();
    await this._read();
    if (this._asked === null) {
      if (!this._around.agent.sends.includes(text)) this._answeredEarlyAt = LONG_AGO;
      return;
    }
    this._answeredEarlyAt = now;
    // That was for its program, and no word for the agent.
    this._enteredAt = LONG_AGO;
    this._hasSentEarly = false;
  }

  private _release(): void {
    const held = this._held;
    this._held = null;
    if (held !== null) this._around.tell(held, null);
  }

  private _hearState(news: Extract<News, { kind: 'state' }>): News | null {
    const before = this._state;
    this._become(news.state.kind);
    // Whoever has said No to a question sees at once that nothing waits any more.
    if (before !== 'working' || !this._ending.isDue) return news;
    this._held = news;
    return null;
  }

  /** Whoever has gone to another conversation waits for no words of the one before. */
  private _change(news: Extract<News, { kind: 'conversation' }>): News {
    const byThePerson = Date.now() - Math.max(this._enteredAt, this._chosenAt) < TAKEN_UP_WITHIN_MS;
    this._ending.forget();
    this._isUntouched = true;
    if (byThePerson) this._ending.leave();
    this.moved();
    return byThePerson ? { ...news, byThePerson } : news;
  }

  /** It may take a while to draw what was said before. */
  private _isNew(): boolean {
    return this._isUntouched && AT_REST.has(this._state);
  }

  private _become(state: TerminalState['kind']): void {
    this._state = state;
    this._spelled = 0;
    this._isThere ||= state === 'working' || AT_REST.has(state);
    if (!MAY_ASK.has(state)) {
      this._ask(null);
      this._askedLast = null;
      this._isChosen = false;
    }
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
    this._refusals.forget();
    this._ending.leave();
    this._isUntouched = false;
    if (!this._isUnderWay) this._isAnswered = false;
    // It cannot work while that question stands there.
    if (this._hasChoice) this._takeAnswer();
    if (this._isUnderWay) return;
    if (this._hasSentEarly || now - this._enteredAt < TAKEN_UP_WITHIN_MS || (this._hasSent && now - this._overAt < GOES_ON_WITHIN_MS)) this._takeAnswer();
    this._isUnderWay = true;
    this._isCalled = now - this._calledAt < TAKEN_UP_WITHIN_MS;
    this._hasSent = false;
    this._hasSentEarly = false;
    this._isStopped = false;
  }

  private _end(): void {
    const at = Date.now();
    this._isUnderWay = false;
    this._overAt = at;
    this._ending.begin({ at, isAnswered: this._isAnswered || this._isCalled, isStopped: this._isStopped, isAfterAChoice: at - this._chosenAt < REFUSED_WITHIN_MS });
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

  /** One after the other without any work between them: its state says nothing of that. For every change of a file it asks in the same words, so when the first is answered this is another one. */
  private _compare(words: string): void {
    const isAnother = words !== this._askedLast || (this._isChosen && this._isThere);
    if (this._askedLast !== null && isAnother) this._around.tell({ kind: 'asks-anew' }, null);
    this._askedLast = words;
    this._isChosen = false;
  }

  private _lookIn(ms: number, since: number): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      const now = Date.now();
      const left = DRAWN_AFTER_MS - (now - this._movedAt);
      const longest = LONGEST_DRAWING_MS[MAY_ASK.has(this._state) ? 'question' : 'words'];
      this._timer = left > 0 && now - since < longest ? this._lookIn(left, since) : null;
      if (this._timer === null) void this._read();
    }, ms);
  }

  private async _read(): Promise<void> {
    const seen = await this._around.look();
    if (this._isGone) return;
    this._hearRefusal(seen);
    const said = this._around.agent.said(seen);
    if (MAY_ASK.has(this._state)) {
      this._isAskedByTheAgent = said?.kind === 'choice' && said.isOwn === true;
      this._ask(said?.kind === 'choice' ? beginningOf([said.words]) : null);
    }
    else if (this._ending.isDue) {
      this._hasChoice = said?.kind === 'choice';
      this._ending.judge(said);
    } else if (said !== null) this._readAtRest(said);
  }

  /** Its program may have said that it knows no such command. */
  private _hearRefusal(seen: Seen): void {
    const words = this._refusals.in(seen);
    if (words !== null) this._around.tell({ kind: 'unknown-command', words }, null);
  }

  /** Nothing new is to be found. The person may have said No to a question, and an old answer may stand there. */
  private _readAtRest(said: Said): void {
    if (this._hasChoice && said.kind !== 'choice') {
      this._hasChoice = false;
      this._around.tell({ kind: 'question-gone' }, null);
    } else if (this._isNew()) this._ending.remember(said);
  }

  private _ask(words: string | null): void {
    if (words !== null) this._compare(words);
    if (words === this._asked) return;
    this._asked = words;
    this._around.asks(words);
    clearTimeout(this._doubt ?? undefined);
    if (this._isThere) return;
    // Its program says nothing about itself before it is there, so its state is told from here.
    if (words === null) {
      this._state = 'starting';
      this._around.tell({ kind: 'state', state: { kind: 'starting' } }, null);
    } else this._doubt = setTimeout(() => { if (this._state === 'starting') this._around.tell({ kind: 'state', state: { kind: 'waiting', about: null } }, null); }, SURELY_ASKS_AFTER_MS);
  }
}
