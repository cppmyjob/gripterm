import { type Agent, type Seen, commandOf } from '@gripterm/core';

/**
 * Words that begin with a command, from the moment they are sent until a turn begins or the
 * program of the agent says that it knows no such command. It says so on its screen alone, and
 * the same may stand there from the time before. Nobody waits for that by the clock: a busy
 * computer takes its time.
 */
export class Refusals {
  private readonly _refuses: Agent['refuses'];
  private _sent: { readonly words: string; readonly command: string; readonly before: number } | null = null;

  constructor(refuses: Agent['refuses']) {
    this._refuses = refuses;
  }

  /** Something was sent that may still be refused. */
  public get isDue(): boolean {
    return this._sent !== null;
  }

  /** These go now, and the screen is as it was before. */
  public sends(words: string, seen: Seen): void {
    const command = commandOf(words);
    this._sent = command === '' || this._refuses === undefined ? null : { words, command, before: this._count(command, seen) };
  }

  /** The words that were refused; null as long as nobody has said so. */
  public in(seen: Seen): string | null {
    if (this._sent === null || this._count(this._sent.command, seen) <= this._sent.before) return null;
    const { words } = this._sent;
    this._sent = null;
    return words;
  }

  /** The agent has begun to work. */
  public forget(): void {
    this._sent = null;
  }

  private _count(command: string, seen: Seen): number {
    return this._refuses?.(seen).filter((one) => one === command).length ?? 0;
  }
}
