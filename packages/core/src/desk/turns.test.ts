import { describe, expect, it } from 'vitest';
import type { Reason } from '../terminal/reason';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import { type NewsOfTurns, learnTurn, reasonForTomorrow } from './turns';

const AT = 90;
type How = Extract<NewsOfTurns, { kind: 'turn-over' }>['how'];
const over = (how: How): NewsOfTurns => ({ kind: 'turn-over', how, at: AT });
const old = (kind: Reason['kind']): Reason => ({ kind, since: 7 });
/** The reason after all of this news, one after the other. */
const after = (reason: Reason | null, ...news: readonly NewsOfTurns[]): Reason | null | undefined => news.reduce<Pick<Terminal, 'answered' | 'ended' | 'reason'>>((terminal, one) => ({ ...terminal, ...learnTurn(terminal, one) }), { reason }).reason;

describe('a turn that is over', () => {
  it.each<[How, Reason | null]>([
    ['question', { kind: 'asks', since: AT }],
    ['words', { kind: 'unseen', since: AT }],
    ['nothing', { kind: 'unseen', since: AT }],
    ['stopped', null],
    ['shortened', null],
  ])('with "%s" gives the person a reason to come, or none. When they had said something, what they have not seen is an answer', (how, reason) => {
    expect([after(null, over(how)), after(null, { kind: 'answered' }, over(how))]).toStrictEqual([reason, reason?.kind === 'unseen' ? { ...reason, isUrgent: true } : reason]);
  });

  it('and was an answer that nobody has seen: it stays one, whatever the agent says unasked after it', () => {
    const later: NewsOfTurns = { kind: 'turn-over', how: 'words', at: AT + 1 };
    const answered = [{ kind: 'answered' }, over('words')] as const;
    expect([after(null, ...answered, later), after(null, ...answered, { kind: 'looked' }, later)]).toStrictEqual([{ kind: 'unseen', since: AT + 1, isUrgent: true }, { kind: 'unseen', since: AT + 1 }]);
  });

  it.each<Reason['kind']>(['asks', 'cut-off', 'command-cut-off'])('and was begun by nobody here leaves "%s" as it is, unless there is a new question', (kind) => {
    expect((['words', 'nothing', 'stopped', 'shortened'] as const).map((how) => after(old(kind), over(how)))).toStrictEqual([old(kind), old(kind), old(kind), old(kind)]);
    expect(after(old(kind), over('question'))).toStrictEqual({ kind: 'asks', since: AT });
  });

  it('and nobody could see how: that is no reason as long as the person is there, and it is one when they go before it was drawn', () => {
    const hidden: NewsOfTurns = { kind: 'turn-over', how: 'nothing', at: AT, isHidden: true };
    const [looks, goes]: readonly [NewsOfTurns, NewsOfTurns] = [{ kind: 'looked' }, { kind: 'left' }];
    const UNSEEN = { kind: 'unseen', since: AT };
    const comes: NewsOfTurns = { kind: 'looked', isComing: true };
    expect([after(null, hidden, looks), after(null, hidden, looks, goes), after(null, hidden, looks, goes, comes), after(null, hidden, looks, goes, over('question'))]).toStrictEqual([null, UNSEEN, null, { kind: 'asks', since: AT }]);
    expect([after(null, { kind: 'answered' }, hidden, looks, goes), after(null, hidden, looks, over('words'), goes), after(null, over('words'), looks, goes), after(old('asks'), goes)]).toStrictEqual([{ ...UNSEEN, isUrgent: true }, null, null, old('asks')]);
    // Whoever has come to it once knows of it, and it does not call them again. That there are no words may be certain only then.
    expect([after(null, hidden, looks, goes, comes, goes), after(null, hidden, comes, goes), after(null, hidden, looks, over('silent'), goes)]).toStrictEqual([null, null, null]);
  });

  it('because the service has refused does not wait for a command that still runs, whoever has begun it', () => {
    expect(after(null, { kind: 'turn-over', how: 'nothing', at: AT, isRefused: true })).toStrictEqual({ kind: 'unseen', since: AT, isUrgent: true });
  });

  it('is newer than one nobody has looked at, unless nobody has asked for it and it has left no words', () => {
    expect(after(old('unseen'), over('words'))).toStrictEqual({ kind: 'unseen', since: AT });
    expect((['nothing', 'silent'] as const).map((how) => after(old('unseen'), over(how)))).toStrictEqual([old('unseen'), old('unseen')]);
    expect(after(old('unseen'), { kind: 'turn-over', how: 'silent', at: AT, isRefused: true })).toStrictEqual({ kind: 'unseen', since: AT, isUrgent: true });
  });

  it('is one that somebody has to hear of when another agent waits for the answer', () => {
    const reason = learnTurn({ reason: null, expects: ['passed', 'failed'] }, over('words'))?.reason;
    expect(reason).toStrictEqual({ kind: 'unseen', since: AT, isUrgent: true });
  });

  it('may be told again when more of its words are drawn, and then what was told first counts for nothing', () => {
    expect((['nothing', 'stopped'] as const).map((first) => after(old('cut-off'), { kind: 'answered' }, over(first), over('question')))).toStrictEqual([{ kind: 'asks', since: AT }, { kind: 'asks', since: AT }]);
    expect([after(old('asks'), { kind: 'answered' }, over('nothing'), over('shortened')), after(old('unseen'), over('nothing'), over('shortened')), after(null, over('nothing'), over('shortened'))]).toStrictEqual([old('asks'), old('unseen'), null]);
    expect(after(old('asks'), over('nothing'), over('words'))).toStrictEqual(old('asks'));
  });
});

describe('what was asked', () => {
  it('is answered when the person has said something, whatever comes of that', () => {
    expect((['words', 'stopped'] as const).map((how) => after(old('asks'), { kind: 'answered' }, over(how)))).toStrictEqual([{ kind: 'unseen', since: AT, isUrgent: true }, null]);
    expect(after(old('asks'), { kind: 'answered' })).toBeNull();
  });

  it('stands again when there was no turn: the conversation was only made shorter', () => {
    expect(after(old('asks'), { kind: 'answered' }, { kind: 'answered' }, over('shortened'))).toStrictEqual(old('asks'));
    expect(after(old('asks'), { kind: 'answered' }, over('shortened'), over('shortened'))).toStrictEqual(old('asks'));
  });

  it('is gone when its choices have left the screen of an agent at rest, and does not come back when the conversation is made shorter later', () => {
    const gone: NewsOfTurns = { kind: 'question-gone' };
    expect([after(old('asks'), gone), after(old('asks'), gone, { kind: 'answered' }, over('shortened')), after(old('cut-off'), gone)]).toStrictEqual([null, null, old('cut-off')]);
  });

  it('is not answered by a look, and one that was not seen is', () => {
    const kinds = ['asks', 'cut-off', 'command-cut-off', 'unseen'] as const;
    expect(kinds.map((kind) => after(old(kind), { kind: 'looked' }))).toStrictEqual([old('asks'), old('cut-off'), old('command-cut-off'), null]);
  });

  it('nothing changes with news that says nothing new', () => {
    const reason = old('asks');
    expect([learnTurn({ reason }, over('words')), learnTurn({ reason }, { kind: 'looked' }), learnTurn({}, { kind: 'looked' }), learnTurn({ answered: { before: null } }, { kind: 'answered' }), learnTurn({}, over('stopped'))]).toStrictEqual([null, null, null, null, null]);
    expect(learnTurn({ reason: old('unseen'), answered: { before: reason } }, { kind: 'looked' })).toStrictEqual({ reason: null });
  });
});

describe('when everything ends now, the next time', () => {
  const tomorrow = (state: TerminalState, reason: Reason | null = null, isInTurn = true): Reason | null => reasonForTomorrow({ state, since: 50, reason, isInTurn });
  const WAITING: TerminalState = { kind: 'waiting', about: null };

  it('a question, the work and a command are remembered with their time', () => {
    expect([tomorrow(WAITING), tomorrow({ kind: 'working' }), tomorrow({ kind: 'background' }, null, false)]).toStrictEqual([{ kind: 'asks', since: 50 }, { kind: 'cut-off', since: 50 }, { kind: 'command-cut-off', since: 50 }]);
  });

  it('a question it has asked outside of a turn it asks again by itself', () => {
    expect(tomorrow(WAITING, null, false)).toBeNull();
  });

  it.each<TerminalState>([{ kind: 'idle' }, { kind: 'starting' }, { kind: 'unclear' }, { kind: 'stopped', code: 0, why: null }])('one that is $kind keeps the reason it has', (state) => {
    expect([tomorrow(state), tomorrow(state, old('unseen')), tomorrow(state, old('asks'), false)]).toStrictEqual([null, old('unseen'), old('asks')]);
  });

  it('a question counts more than what was cut off, that more than a command, and that more than what nobody has seen', () => {
    expect([tomorrow({ kind: 'working' }, old('asks')), tomorrow({ kind: 'background' }, old('cut-off')), tomorrow({ kind: 'working' }, old('unseen')), tomorrow({ kind: 'background' }, old('unseen')), tomorrow({ kind: 'working' }, old('command-cut-off')), tomorrow(WAITING, old('cut-off')), tomorrow(WAITING, old('asks'))])
      .toStrictEqual([old('asks'), old('cut-off'), { kind: 'cut-off', since: 50 }, { kind: 'command-cut-off', since: 50 }, { kind: 'cut-off', since: 50 }, { kind: 'asks', since: 50 }, { kind: 'asks', since: 50 }]);
  });

  it('of several questions the last one is remembered: what was asked before it may be passed on to somebody else', () => {
    expect(reasonForTomorrow({ state: WAITING, since: 50, asked: 70, reason: old('asks'), isInTurn: true })).toStrictEqual({ kind: 'asks', since: 70 });
  });
});
