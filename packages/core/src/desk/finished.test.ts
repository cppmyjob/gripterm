import { describe, expect, it } from 'vitest';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { hasFinished } from './finished';
import { type News, learn } from './learn';
import { obey } from './obey';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: 'old-one' }, ...over });
const desk = (...terminals: readonly Terminal[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals });
const state = (kind: 'background' | 'idle' | 'unclear' | 'working'): News => ({ kind: 'state', state: { kind } });
const isFinished = (one: Terminal, _place = 0, all: readonly Terminal[] = [one]): boolean => hasFinished(all, one);
type How = Extract<News, { kind: 'turn-over' }>['how'];
const over = (how: How): News => ({ kind: 'turn-over', how, at: 4000 });
const after = (before: Desk, ...news: readonly News[]): Desk => news.reduce((now, one) => learn(now, at(1), one, 5000), before);
/** One that has worked, with these last words, and what else has come. */
const worked = (how: How, ...news: readonly News[]): boolean => { const { terminals } = after(desk(terminal(1)), state('working'), state('idle'), over(how), ...news); return terminals.every(isFinished); };

describe('a terminal has finished', () => {
  it('when its last turn has come to an end by itself, with words or without any', () => {
    expect((['words', 'silent'] as const).map((how) => worked(how))).toStrictEqual([true, true]);
  });

  it('not when nobody has set it to work, when the person has stopped it, or as long as nobody knows how it has ended', () => {
    const fresh = desk(terminal(1));
    expect([fresh.terminals.every(isFinished), worked('stopped'), worked('nothing')]).toStrictEqual([false, false, false]);
    expect(worked('nothing', over('silent'))).toBe(true);
  });

  it('and that it was certain only later that it had no words takes nothing back: the person may have looked by then, or have put the question before it aside', () => {
    const reasonOf = (...news: readonly News[]): unknown => after(desk(terminal(1)), ...news).terminals[0]?.reason?.kind;
    const turn = [state('working'), state('idle'), over('nothing')];
    expect([reasonOf(...turn), reasonOf(...turn, over('silent')), reasonOf(...turn, { kind: 'looked' }, over('silent'))]).toStrictEqual(['unseen', 'unseen', undefined]);
    expect(worked('nothing', { kind: 'looked' }, over('silent'))).toBe(true);
  });

  it('not when its service has refused: the work is broken off then. It has once that goes well', () => {
    const refused: News = { kind: 'turn-over', how: 'silent', at: 4000, isRefused: true };
    expect([worked('nothing', refused), worked('nothing', refused, state('working'), state('idle'), { kind: 'turn-over', how: 'words', at: 5000 })]).toStrictEqual([false, true]);
  });

  it('not when it has begun something new, and it is as before when the conversation was only made shorter', () => {
    expect([worked('words', state('working')), worked('words', state('working'), state('idle'), over('shortened')), worked('stopped', state('working'), state('idle'), over('shortened'))]).toStrictEqual([false, true, false]);
  });

  it('not when it has asked something, until that is answered or taken away', () => {
    const asked = after(desk(terminal(1)), state('working'), state('idle'), over('question'));
    const dismissed = obey(asked, { by: { kind: 'person', at: 'here' }, deed: { kind: 'dismiss', terminal: at(1) } }, { now: 6000, agents: [] });
    expect([asked, dismissed.kind === 'done' ? dismissed.desk : asked].map(({ terminals }) => terminals.map(isFinished))).toStrictEqual([[false], [true]]);
  });

  it('not in another conversation, or in a fresh one', () => {
    expect(worked('words', { kind: 'conversation', id: 'new-one', byThePerson: true })).toBe(false);
    const ended = after(desk(terminal(1)), state('working'), state('idle'), over('words'), { kind: 'ended', code: 0, why: null });
    const again = (fresh: boolean): boolean => { const outcome = obey(ended, { by: { kind: 'person', at: 'here' }, deed: { kind: 'restart', terminal: at(1), fresh } }, { now: 6000, agents: [] }); return outcome.kind === 'done' && outcome.desk.terminals.every(isFinished); };
    expect([again(false), again(true)]).toStrictEqual([true, false]);
  });

  it('also when its program is only being started again, or has ended since. Not while a command of it runs, or while nobody can say what it does', () => {
    const is = (kind: TerminalState): boolean => isFinished(terminal(1, { isDone: true, state: kind }));
    expect([is({ kind: 'starting' }), is({ kind: 'waiting', about: null }), is({ kind: 'stopped', code: 0, why: null }), is({ kind: 'background' }), is({ kind: 'unclear' })]).toStrictEqual([true, true, true, false, false]);
  });

  it('not as long as the person has noted something on it, or has begun to write to it, or it has not taken its first words, or has to be told what came of another one', () => {
    const is = (more: Partial<Terminal>): boolean => isFinished(terminal(1, { isDone: true, ...more }));
    expect([is({ reason: { kind: 'unseen', since: 1 } }), is({ reason: { kind: 'cut-off', since: 1 } }), is({ note: 'waits for Ben' }), is({ begun: true }), is({ firstWords: 'go' }), is({ owed: [{ from: 2, answer: 'passed' }] }), is({ owed: [] })]).toStrictEqual([true, false, false, false, false, false, true]);
  });
});
