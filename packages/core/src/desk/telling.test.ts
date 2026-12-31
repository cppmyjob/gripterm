import { describe, expect, it } from 'vitest';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import { hearsWhen, phraseFor, toTell } from './telling';

const FAILED = { from: 12, answer: 'failed' };
const terminal = (over: Partial<Terminal> = {}): Terminal => ({ address: { machine: 'home', number: 1 }, name: 'SHOP-101', agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: null, isDone: true, owed: [FAILED, { from: 13, answer: null }], ...over });
const state = (kind: 'background' | 'starting' | 'unclear' | 'working'): Partial<Terminal> => ({ state: { kind } });
const waiting: TerminalState = { kind: 'waiting', about: null };

describe('whoever has opened a terminal is told what came of it', () => {
  it.each<[string, Partial<Terminal>]>([
    ['has brought its turn to an end', {}], ['holds a command in the background', state('background')], ['has said something nobody has read yet', { reason: { kind: 'unseen', since: 1 } }], ['had a command running the evening before', { reason: { kind: 'command-cut-off', since: 1, isEarlier: true } }],
  ])('when it %s: the first news first', (_when, over) => {
    expect(toTell(terminal(over))).toStrictEqual({ news: FAILED, mail: [] });
  });

  it.each<[string, Partial<Terminal>]>([
    ['it works', state('working')], ['it only starts', state('starting')], ['nobody can say what it does', state('unclear')], ['it waits for the person', { state: waiting }], ['it has ended', { state: { kind: 'stopped', code: 0, why: null } }],
    ['it has asked the person', { reason: { kind: 'asks', since: 1 } }], ['it has asked them the evening before', { reason: { kind: 'asks', since: 1, isEarlier: true } }],
    ['somebody has stopped it', { isDone: false }], ['nobody knows how its turn has ended', { isDone: null }], ['something is begun in its line', { begun: true }], ['it has not taken its own first words yet', { firstWords: 'go' }], ['there is nothing to tell', { owed: [] }], ['there never was', { owed: undefined as never }],
  ])('and not while %s', (_while, over) => {
    expect(toTell(terminal(over))).toBeNull();
  });
});

describe('and the person can be told beforehand when that will be', () => {
  it.each<[string, Partial<Terminal>]>([
    ['works', state('working')], ['waits for them in the middle of its turn', { state: waiting }], ['only starts', state('starting')], ['has just come to rest', {}], ['has not taken its own first words yet', { firstWords: 'go' }], ['was called by Gripterm a moment ago', { isDone: false, isCalled: true }],
  ])('after its turn, when it %s', (_when, over) => {
    expect(hearsWhen(terminal(over))).toBe('after-its-turn');
  });

  it.each<[string, Partial<Terminal>]>([
    ['they have stopped it', { isDone: false }], ['it has asked them', { reason: { kind: 'asks', since: 1 } }], ['they have begun to write there', { begun: true }],
  ])('only after their next word to it, when %s', (_when, over) => {
    expect(hearsWhen(terminal(over))).toBe('after-your-word');
  });

  it('and nothing is said when there is nothing to tell', () => {
    expect(hearsWhen(terminal({ owed: [], mail: [{ from: 2, text: 'x', isTold: true }] }))).toBeNull();
  });
});

it('the words for it say who speaks and name the terminal by its number: its name was made up by an agent', () => {
  expect([FAILED, { from: 13, answer: null }].map((news) => phraseFor({ news, mail: [] }))).toStrictEqual([
    'Gripterm, not the person: terminal t12 answered: failed',
    'Gripterm, not the person: terminal t13 has stopped without an answer. Do not open it again, tell the person.',
  ]);
});
