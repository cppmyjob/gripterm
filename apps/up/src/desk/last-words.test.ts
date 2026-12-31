import type { Desk, Terminal } from '@gripterm/core';
import { expect, it } from 'vitest';
import { LastWords } from './last-words';

const at = (number: number): Terminal['address'] => ({ machine: 'home', number });
const deskWith = (...terminals: readonly Partial<Terminal>[]): Desk => ({
  machine: { id: 'home', name: 'Home' }, nextNumber: 9,
  terminals: terminals.map((over, place) => ({ address: at(place + 1), name: 'a', agent: 'first', folder: '/', state: { kind: 'idle' }, since: 0, conversation: null, ...over })),
});
const reason = (since: number): Pick<Terminal, 'reason'> => ({ reason: { kind: 'asks', since } });
/** The first terminal has ended its turn at 5 with this question, or an older one holds. */
const asked = (all: LastWords, words: string, since = 5): void => { all.hear(at(1), { kind: 'turn-over', how: 'question', at: 5 }, { words, reason: { kind: 'asks', since } }); };

it('the last words of an agent go with their reason, wait below its own word, and come back with it', () => {
  const all = new LastWords();
  asked(all, 'Shall I?');
  const on = (...terminals: readonly Partial<Terminal>[]): readonly string[] => all.on(deskWith(...terminals)).map(({ terminal, words }) => `${terminal.number}: ${words}`);
  expect([on(reason(5)), on({ ...reason(5), state: { kind: 'working' } }), on(reason(6)), on({}), on({}, reason(5)), on(reason(5))]).toStrictEqual([['1: Shall I?'], [], [], [], [], ['1: Shall I?']]);
});

it('words that have given no reason are not kept: an older question holds with its own', () => {
  const all = new LastWords();
  asked(all, 'It is done.', 3);
  expect([all.on(deskWith(reason(3))), all.on(deskWith(reason(5)))]).toStrictEqual([[], []]);
});

it('what was said of an end at first goes when there is an answer after all, although its beginning has left the screen', () => {
  const all = new LastWords();
  const unseen = { kind: 'unseen', since: 5 } as const;
  all.hear(at(1), { kind: 'turn-over', how: 'nothing', at: 5 }, { words: 'API Error: 529', reason: unseen });
  const before = all.on(deskWith({ reason: unseen })).map(({ words }) => words);
  all.hear(at(1), { kind: 'turn-over', how: 'words', at: 5 }, { words: null, reason: unseen });
  expect([before, all.on(deskWith({ reason: unseen }))]).toStrictEqual([['API Error: 529'], []]);
});

it('what it asks on its screen stands there while it waits, and its last words after that', () => {
  const all = new LastWords();
  asked(all, 'Shall I?');
  all.ask(at(1), 'npm run build');
  const waiting = { ...reason(5), state: { kind: 'waiting', about: null } } as const;
  const words = (terminal: Partial<Terminal>): readonly string[] => all.on(deskWith(terminal)).map((one) => one.words);
  expect([words(waiting), words(reason(5))]).toStrictEqual([['npm run build'], ['Shall I?']]);
  all.ask(at(1), null);
  expect(words(waiting)).toStrictEqual([]);
});

it('when the program itself asks something of the person that stands there instead', () => {
  const all = new LastWords();
  asked(all, 'Shall I?');
  const held = [{ to: 2, text: 'Once more', since: 1 }];
  const words = (over: Partial<Terminal>): readonly string[] => all.on(deskWith({ ...reason(5), held, ...over }, { name: 'the test' })).map((one) => one.words);
  expect([words({}), words({ state: { kind: 'working' } }), words({ held: [] })]).toStrictEqual([['May it go on writing to "the test"?'], [], ['Shall I?']]);
});

it('one that is gone leaves nothing', () => {
  const all = new LastWords();
  asked(all, 'Shall I?');
  all.ask(at(1), 'npm run build');
  all.forget(at(1));
  expect(all.on(deskWith({ ...reason(5), state: { kind: 'waiting', about: null } }))).toStrictEqual([]);
  expect(all.on(deskWith(reason(5)))).toStrictEqual([]);
});
