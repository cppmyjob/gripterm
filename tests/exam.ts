import { EXAM } from '../packages/testkit/src';
import { type Agents, type RealAgent, handsOf } from './real-agents.ts';
import type { WatchedList } from './watched-list.ts';
import type { OpenedWindow } from './window.ts';

/** Longer than this is no delay any more: the list does not know. */
const AT_MOST_MS = 15_000;

/** Where the exam is held. */
export interface Room {
  readonly window: OpenedWindow;
  readonly list: WatchedList;
  readonly agents: Agents;
}

export interface Mark {
  readonly what: string;
  /** How long after its cause each state was shown; null when it was not. */
  readonly tookMs: readonly (number | null)[];
}

/** One agent answers every question of the exam in a terminal that is in front. The marks say how long the list was behind. */
export async function* sitTheExam({ window, list, agents }: Room, agent: RealAgent, name: string): AsyncGenerator<Mark> {
  const hands = handsOf(window, agent, name);
  for (const { what, act, shows } of EXAM) {
    await list.forget();
    await act(hands);
    const tookMs: (number | null)[] = [];
    for (const { kind, after } of shows) {
      const shownAt = await list.when(name, kind, AT_MOST_MS);
      tookMs.push(shownAt === null ? null : shownAt - (after === 'person' ? hands.actedAt() : agents.spokeAt()));
    }
    yield { what, tookMs };
  }
}
