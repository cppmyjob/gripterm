import type { AgentNews, EnvChange, Launch, Running } from '@gripterm/core';

interface Question {
  readonly args: readonly string[];
  readonly change: EnvChange | undefined;
}

/** A terminal that is not there: a test says what its title, its screen and its person do, and what the program answers. */
export class PretendRunning implements Running {
  public readonly pid = 4242;
  /** Every question the agent asked its own program. */
  public readonly questions: Question[] = [];
  /** Everything the agent told about itself, in order. */
  public readonly told: AgentNews[] = [];

  private _answer: string | null = null;
  private _thinks: (() => Promise<void>) | null = null;
  private readonly _title: ((title: string) => void)[] = [];
  private readonly _flow: ((flow: 'moves' | 'quiet') => void)[] = [];
  private readonly _typed: (() => void)[] = [];

  /** The last state it told, or null while it has said nothing. */
  public get state(): Extract<AgentNews, { kind: 'state' }>['state'] | null {
    return this.told.findLast((news) => news.kind === 'state')?.state ?? null;
  }

  public readonly ask = async (args: readonly string[], change?: EnvChange): Promise<string | null> => {
    this.questions.push({ args, change });
    await this._thinks?.();
    return this._answer;
  };

  public readonly onTitle = (listener: (title: string) => void): void => { this._title.push(listener); };
  public readonly onFlow = (listener: (flow: 'moves' | 'quiet') => void): void => { this._flow.push(listener); };
  public readonly onTyped = (listener: () => void): void => { this._typed.push(listener); };

  /** From now on the program prints this when it is asked; null when it fails. */
  public answers(printed: string | null): void {
    this._answer = printed;
  }

  /** From now on the program takes this long before it prints. */
  public thinks(meanwhile: () => Promise<void>): void {
    this._thinks = meanwhile;
  }

  /** Follows as the program would, and gives back how to stop. */
  public follow({ follow }: Pick<Launch, 'follow'>): () => void {
    return follow(this, (news) => { this.told.push(news); });
  }

  public title(title: string): void {
    for (const listener of this._title) listener(title);
  }

  public flow(flow: 'moves' | 'quiet'): void {
    for (const listener of this._flow) listener(flow);
  }

  public typed(): void {
    for (const listener of this._typed) listener();
  }
}
