import { signal } from '@angular/core';
import type { TerminalState } from '@gripterm/core';
import type { DeskLetter, PageLetter, ProgramLetter, Question, ReasonView, Subject, TerminalView, Told } from '@gripterm/protocol';
import type { Connection } from '../connection/connection';

/** A program whose words are written by the test. */
export class PretendConnection implements Connection {
  public readonly open = signal(true);
  public readonly sent: PageLetter[] = [];
  private readonly _listeners: ((letter: ProgramLetter) => void)[] = [];

  /** The commands without their numbers. */
  public get deeds(): readonly unknown[] {
    return this.sent.flatMap((letter) => (letter.kind === 'command' ? [letter.deed] : []));
  }

  public send(letter: PageLetter): void {
    this.sent.push(letter);
  }

  public onLetter(listener: (letter: ProgramLetter) => void): void {
    this._listeners.push(listener);
  }

  public say(letter: ProgramLetter): void {
    for (const listener of this._listeners) listener(letter);
  }

  /** What was sent until now does not count any more. */
  public forget(): void {
    this.sent.length = 0;
  }

  /** Answers the last command. */
  public answer(refused: string | null = null, opened: number | null = null, isStep = true): void {
    const last = this.sent.findLast((letter) => letter.kind === 'command');
    this.say({ kind: 'answer', id: last?.id ?? '', refused, opened: opened === null ? null : { machine: 'home', number: opened }, ...(refused === null && isStep ? { isStep } : {}) });
  }

  /** The questions of this kind, without their numbers. */
  public questions<Kind extends Subject>(kind: Kind): readonly Question<Kind>[] {
    return this.sent.flatMap((letter) => (letter.kind === 'question' && letter.question.kind === kind ? [letter.question as Question<Kind>] : []));
  }

  /** Answers the last question of this kind, or says why not. */
  public tell<Kind extends Subject>(kind: Kind, answer: Omit<Told<Kind>, 'kind'> | string): void {
    const last = this.sent.findLast((letter) => letter.kind === 'question' && letter.question.kind === kind);
    const id = last?.kind === 'question' ? last.id : 'nobody has asked';
    this.say(typeof answer === 'string' ? { kind: 'told', id, refused: answer, told: null } : { kind: 'told', id, refused: null, told: { kind, ...answer } as unknown as Told });
  }
}

export const terminal = (number: number, state: TerminalState = { kind: 'idle' }, over: Partial<TerminalView> = {}): TerminalView => ({
  address: { machine: 'home', number }, name: `task ${number}`, agent: 'first', works: null, folder: `C:\\work\\${number}`, state, forMs: 0, begun: false, owed: [], reason: null, turn: null, call: state.kind === 'waiting' ? 1 : null, note: null, group: null, openedBy: null, opener: null, canGo: false, closes: null, mail: [], hears: null, asks: null, ...over,
});
/** One the window has concluded something about. Another call is another question. */
export const marked = (number: number, kind: ReasonView['kind'], over: Partial<TerminalView> = {}): TerminalView => terminal(number, { kind: 'idle' }, { reason: { kind, isEarlier: false, forMs: 0 }, call: 1, ...over });

export const deskWith = (terminals: readonly TerminalView[], over: Partial<DeskLetter> = {}): DeskLetter => ({
  kind: 'desk', version: { number: '0.1.0', commit: 'abc1234' }, system: 'windows', machine: { id: 'home', name: 'My computer' }, windowsBuild: null, folder: 'C:\\work',
  agents: [{ kind: 'first', title: 'First Agent', found: true }, { kind: 'second', title: 'Second Agent', found: true }], terminals, visited: [], leaving: [], ...over,
});
