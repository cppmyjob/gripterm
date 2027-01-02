import { type NewsOfTurns, type Said, beginningOf, questionIn } from '@gripterm/core';

type Over = Extract<NewsOfTurns, { kind: 'turn-over' }>;
type Refused = Extract<Said, { kind: 'refused' }>;

/** An agent may say that it rests before it has drawn its last words. By then they are there, also on a busy computer. */
export const WORDS_WITHIN_MS = 5000;

interface Answer {
  readonly text: string;
  readonly isWhole: boolean;
}
const inOne = ({ paragraphs, isWhole }: Extract<Said, { kind: 'answer' }>): Answer => ({ text: paragraphs.join('\n'), isWhole });
/** Of a long answer only the last rows may be on the screen, and more or fewer of them the next time. */
const isTheSame = (one: Answer, other: Answer): boolean => (one.isWhole && other.isWhole ? one.text === other.text : one.text.endsWith(other.text) || other.text.endsWith(one.text));

/** What is known of a turn besides what stands on the screen. */
interface Turn {
  readonly at: number;
  /** Somebody has said something in it, or has begun it so. */
  readonly isAnswered: boolean;
  /** They have stopped it. */
  readonly isStopped: boolean;
  /** They have chosen an answer shortly before the end, and without words that was a No. */
  readonly isAfterAChoice: boolean;
}

/**
 * How the last turn of an agent has ended, by what stands on its screen then. That may be
 * drawn late, and what an earlier turn has left may stand there instead.
 */
export class Ending {
  /** `words` are those of the agent that go with this news. */
  private readonly _tell: (news: Over, words: string | null) => void;
  private _turn: Turn = { at: 0, isAnswered: false, isStopped: false, isAfterAChoice: false };
  /** Until then its last words are looked for. Whoever has scrolled up may come down much later. */
  private _dueUntil = 0;
  /** What was told so far, while there are none. */
  private _told: 'covered' | 'nothing' | 'scrolled' | 'silent' | 'stopped' | null = null;
  private _lastAnswer: Answer | null = null;
  /** It stays on the screen, and is not the end of a later turn. */
  private _lastRefusal: Refused | null = null;
  /** The last one belongs to this turn. */
  private _isRefused = false;

  constructor(tell: (news: Over, words: string | null) => void) {
    this._tell = tell;
  }

  public get isDue(): boolean {
    return Date.now() < this._dueUntil;
  }

  public begin(turn: Turn): void {
    this._turn = turn;
    this._dueUntil = Infinity;
    this._told = null;
    this._isRefused = false;
  }

  /** Nobody looks for its words any more. */
  public leave(): void {
    this._dueUntil = 0;
  }

  /** This stands there and belongs to no turn that we have seen. */
  public remember(said: Said): void {
    if (said.kind === 'answer') this._lastAnswer = inOne(said);
    if (said.kind === 'refused') this._lastRefusal = said;
  }

  /** Another conversation has an old answer of its own. */
  public forget(): void {
    this._lastAnswer = null;
  }

  public judge(said: Said | null): void {
    switch (said?.kind) {
      case 'answer': this._judgeAnswer(said); break;
      case 'choice': this._tellOver('question', beginningOf([said.words])); break;
      case 'shortened': this._tellOver('shortened'); break;
      case 'refused': this._judgeRefusal(said); break;
      case 'nothing': this._judgeNothing(); break;
      case 'scrolled': this._judgeUnread('scrolled'); break;
      case undefined: this._judgeUnread(this._isCertain() ? 'covered' : 'nothing'); break;
    }
  }

  /** The answer before still stands there when somebody has stopped it before its first word, or when it has begun by itself and had nothing to say. */
  private _judgeAnswer(said: Extract<Said, { kind: 'answer' }>): void {
    const { paragraphs, isWhole } = said;
    const now = inOne(said);
    if (this._lastAnswer !== null && isTheSame(this._lastAnswer, now) && (this._turn.isStopped || !this._turn.isAnswered)) { this._judgeNothing(); return; }
    this._lastAnswer = now;
    const question = questionIn(paragraphs);
    if (question !== null) this._tellOver('question', question);
    else this._tellOver('words', isWhole ? beginningOf(paragraphs) : null);
  }

  private _judgeRefusal(said: Refused): void {
    const { isAnswered, isStopped } = this._turn;
    const isTheLast = this._lastRefusal?.words === said.words && this._lastRefusal.below === said.below;
    // Below an old one the words of the person would stand. They may say the same each time, and then it is a new one that only looks like the last.
    if (isTheLast && !this._isRefused && (isStopped || !isAnswered)) { this._judgeNothing(); return; }
    const how = this._isCertain() ? 'silent' : 'nothing';
    if (isTheLast && this._told === how) return;
    this._lastRefusal = said;
    this._isRefused = true;
    this._told = how;
    // There may be an answer after all.
    this._dueUntil = Infinity;
    this._tell({ kind: 'turn-over', how, at: this._turn.at, isRefused: true }, beginningOf([said.words]));
  }

  /** There may be some later: the drawing takes a while. It is told all the same, once, and once more when it is certain. */
  private _judgeNothing(): void {
    const { at, isStopped, isAfterAChoice } = this._turn;
    if (this._told === 'stopped' || this._told === 'silent') return;
    const how = isStopped || isAfterAChoice ? 'stopped' : this._isCertain() ? 'silent' : 'nothing';
    // What was stopped has left an old answer on the screen, and that may be drawn anew at any time.
    if (how === 'stopped') this._dueUntil = at + WORDS_WITHIN_MS;
    if (this._told === how) return;
    this._told = how;
    this._tell({ kind: 'turn-over', how, at }, null);
  }

  /** There may be words that nobody can read now: something else lies over them, or somebody has scrolled up. Whoever has stopped it there knows how it has ended. What lies there for a moment only is the drawing itself. */
  private _judgeUnread(why: 'covered' | 'nothing' | 'scrolled'): void {
    if (this._told !== null && (this._told !== 'nothing' || why !== 'covered')) return;
    const { at, isStopped } = this._turn;
    this._told = isStopped && why === 'scrolled' ? 'stopped' : why;
    this._tell({ kind: 'turn-over', how: this._told === 'stopped' ? 'stopped' : 'nothing', at, ...(this._told === 'scrolled' ? { isHidden: true } : {}), ...(this._told === 'covered' ? { isCovered: true } : {}) }, null);
  }

  private _isCertain(): boolean {
    return Date.now() - this._turn.at >= WORDS_WITHIN_MS;
  }

  private _tellOver(how: Over['how'], words: string | null = null): void {
    this._dueUntil = 0;
    this._tell({ kind: 'turn-over', how, at: this._turn.at }, words);
  }
}
