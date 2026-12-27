import { signal } from '@angular/core';
import type { TerminalState } from '@gripterm/core';
import type { DeskLetter, PageLetter, ProgramLetter, TerminalView } from '@gripterm/protocol';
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
  public answer(refused: string | null = null, opened: number | null = null): void {
    const last = this.sent.findLast((letter) => letter.kind === 'command');
    this.say({ kind: 'answer', id: last?.id ?? '', refused, opened: opened === null ? null : { machine: 'home', number: opened } });
  }
}

export const terminal = (number: number, state: TerminalState = { kind: 'idle' }, over: Partial<TerminalView> = {}): TerminalView => ({
  address: { machine: 'home', number }, name: `task ${number}`, agent: 'first', folder: `C:\\work\\${number}`, state, forMs: 0, ...over,
});

export const deskWith = (terminals: readonly TerminalView[], over: Partial<DeskLetter> = {}): DeskLetter => ({
  kind: 'desk', version: { number: '0.1.0', commit: 'abc1234' }, machine: { id: 'home', name: 'My computer' }, windowsBuild: null, folder: 'C:\\work',
  agents: [{ kind: 'first', title: 'First Agent', found: true }, { kind: 'second', title: 'Second Agent', found: true }], terminals, ...over,
});
