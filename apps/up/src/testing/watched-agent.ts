import type { News, Said, TerminalState } from '@gripterm/core';
import { Turns } from '../terminals/turns';

export const ENTER = '\r';
export const ESC = '\u001B';
/** When the clock of these tests begins. */
export const START = 1_000_000;
const SECOND = 1000;

export const answer = (...paragraphs: readonly string[]): Said => ({ kind: 'answer', paragraphs, isWhole: true });
export const choice = (words: string): Said => ({ kind: 'choice', words });
export const NOTHING: Said = { kind: 'nothing' };

/** An agent whose screen says what the test puts there. */
export function watched(sends: readonly string[] = [ENTER]): { readonly turns: Turns; readonly told: readonly string[]; readonly asked: readonly (string | null)[]; readonly shows: (said: Said | null, line?: string | null) => void; readonly is: (...kinds: readonly Exclude<TerminalState['kind'], 'stopped'>[]) => void } {
  const screen: { said: Said | null; line: string | null } = { said: NOTHING, line: '' };
  const told: string[] = [];
  const asked: (string | null)[] = [];
  const inShort = (news: News): string => (news.kind === 'turn-over' ? `${news.how} at ${(news.at - START) / SECOND}${news.isCovered === true ? ', covered' : ''}` : news.kind);
  const turns = new Turns({
    agent: { said: () => screen.said, line: () => screen.line, sends },
    look: async () => await Promise.resolve({ rows: [], written: [], cursor: null }),
    // That it rests now the test has said itself.
    tell: (news, words) => { if (news.kind !== 'state') told.push(words === null ? inShort(news) : `${inShort(news)}: ${words}`); },
    asks: (words) => { asked.push(words); },
  });
  return {
    turns, told, asked,
    shows: (said, line = '') => { Object.assign(screen, { said, line }); turns.moved(); },
    is: (...kinds) => { for (const kind of kinds) turns.hear({ kind: 'state', state: kind === 'waiting' ? { kind, about: null } : { kind } }); },
  };
}
