import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import { type Order, orderFor, wordsOf } from './carry';
import type { Desk } from './desk';
import { toClose } from './finished';
import { type News, learn } from './learn';
import { obey } from './obey';
import { hearsWhen, phraseFor, toTell } from './telling';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 1, conversation: { id: `c${number}` }, isDone: true, isReached: true, ...over });
const openedBy = (number: number, over: Partial<Terminal> = {}): Partial<Terminal> => ({ group: 1, origin: { by: 'agent', number, name: 'x' }, ...over });
/** The first has opened 12, from which it waits for an answer. Nobody brings anything from 13 or to it: it is another agent. */
const deskWith = (first: Partial<Terminal> = {}, other: Partial<Terminal> = {}): Desk => ({
  machine: { id: 'home', name: 'Home' }, nextNumber: 50,
  terminals: [terminal(1, { group: 1, ...first }), terminal(12, openedBy(1, { answers: ['passed'], expects: ['passed'], ...other })), terminal(13, openedBy(1, { isReached: false }))],
});
function does(desk: Desk, number: number, deed: Deed): Desk {
  const by: Author = { kind: 'agent', terminal: at(number) };
  const outcome = obey(desk, { by, deed }, { now: 5000, agents: ['first-agent'], guarded: { 'first-agent': new Set() } });
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const writes = (desk: Desk, from: number, to: number | null, text = 'Look at this'): Desk => does(desk, from, { kind: 'write', terminal: at(from), to, text });
const answers = (desk: Desk, from: number): Desk => does(desk, from, { kind: 'answer', terminal: at(from), answer: 'passed' });
const hears = (desk: Desk, number: number, ...news: readonly News[]): Desk => news.reduce((now, one) => learn(now, at(number), one, 6000), desk);
const of = (desk: Desk, number: number): Terminal => desk.terminals.find(({ address }) => address.number === number) ?? terminal(0);
/** Who brings what there, as somebody would say it. */
function order(desk: Desk, number: number, hasAStep = false): string | null {
  const next = orderFor(desk, of(desk, number), hasAStep);
  if (next === null) return null;
  return `t${next.by.number} ${next.kind === 'send' ? `brings: ${next.message.text}` : `says: ${phraseFor(next.what)}`}`;
}
const messageOf = (next: Order | null): Extract<News, { kind: 'brought' }> => { if (next?.kind !== 'send') throw new Error('There is no message.'); return { kind: 'brought', message: next.message }; };
const state = (kind: 'background' | 'idle' | 'starting' | 'unclear' | 'working'): Partial<Terminal> => ({ state: { kind } });
const ASKS_FIRST: TerminalState = { kind: 'waiting', about: null };
const [WORKS, RESTS]: readonly [News, News] = [{ kind: 'state', state: { kind: 'working' } }, { kind: 'state', state: { kind: 'idle' } }];

describe('what one agent writes to another', () => {
  it.each<[string, Partial<Terminal>]>([['works', state('working')], ['asks whether it may do something', { state: ASKS_FIRST, isInTurn: true }]])('goes to one that %s only when its program says that there is a next step. With its last words it would begin another turn, and a question in them would be lost', (_when, over) => {
    const desk = writes(deskWith({}, { isDone: false, ...over }), 1, 12);
    expect([order(desk, 12), order(desk, 12, true), toTell(of(desk, 12)), hearsWhen(of(desk, 12))]).toStrictEqual([null, 't1 brings: Look at this', null, 'in-its-turn']);
  });

  it.each<[string, Partial<Terminal>]>([
    ['rests', {}], ['has left something running', state('background')], ['rests, and words of the person are begun in its line', { begun: true }],
  ])('is brought by the program of the one who has written it, as soon as it is there, when the other %s. Nothing is typed for that', (_when, over) => {
    const desk = writes(deskWith({}, { isDone: true, ...over }), 1, 12);
    expect([order(desk, 12), toTell(of(desk, 12)), hearsWhen(of(desk, 12))]).toStrictEqual(['t1 brings: Look at this', null, 'now']);
  });

  it.each<[string, Partial<Terminal>]>([
    ['the person has stopped it', { isDone: false }], ['it has asked them something', { reason: { kind: 'asks', since: 1 } }], ['nobody has seen how its turn has ended', { isDone: null }],
  ])('waits for a word of the person when %s', (_when, over) => {
    const desk = writes(deskWith({}, over), 1, 12);
    expect([order(desk, 12), toTell(of(desk, 12)), hearsWhen(of(desk, 12))]).toStrictEqual([null, null, 'after-your-word']);
  });

  it.each<[string, Partial<Terminal>]>([['is asked something by its program before or after a turn', { state: ASKS_FIRST }], ['only starts', state('starting')], ['has not taken its own first words yet', { firstWords: 'go' }], ['does what nobody can read', state('unclear')]])('waits while the other %s', (_when, over) => {
    expect(order(writes(deskWith({}, over), 1, 12), 12)).toBeNull();
  });

  it('reaches one who has asked it something itself, and nobody else does', () => {
    const asks = { wrote: 'asked', reason: { kind: 'asks', since: 1 } } as const;
    expect(order(writes(deskWith({}, asks), 1, 12, 'The second one'), 12)).toBe('t1 brings: The second one');
  });

  it('from one whose program brings nothing it is only said that there is something: the words are not to look like those of Gripterm', () => {
    expect(order(writes(deskWith(), 13, null), 1)).toBe('t1 says: Gripterm, not the person: terminal t13 has written to you. Call read_messages.');
  });

  it('to one whose program brings nothing it goes as before', () => {
    const desk = writes(deskWith(), 1, 13);
    const what = toTell(of(desk, 13));
    expect([order(desk, 13), what === null ? null : phraseFor(what)]).toStrictEqual([null, 'Gripterm, not the person: terminal t1 has written to you. Call read_messages.']);
  });

  it('ends with a line by which the other knows how to answer with the tool of Gripterm, and no two are the same', () => {
    const message = { from: 12, text: 'Look\nat this' };
    expect([wordsOf(message, { number: 7, isFromTheOpener: false }), wordsOf({ ...message, from: 1 }, { number: 8, isFromTheOpener: true })]).toStrictEqual([
      'Look\nat this\n\n(Message 7 from t12 in Gripterm. To answer call send_message of gripterm with to "t12".)', 'Look\nat this\n\n(Message 8 from t1 in Gripterm. To answer call send_message of gripterm.)',
    ]);
  });
});

describe('what Gripterm itself has to say', () => {
  it('its own program says to an agent, after what the others have written before', () => {
    const desk = answers(writes(deskWith(state('working')), 12, null, 'It was slow'), 12);
    expect(order(desk, 1, true)).toBe('t12 brings: It was slow');
    expect(order(hears(desk, 1, messageOf(orderFor(desk, of(desk, 1), true))), 1, true)).toBe('t1 says: Gripterm, not the person: terminal t12 answered: passed');
  });

  it('that it may go on is said before all that others have written, also to one that has asked for it with its last words', () => {
    const stands = { at: { workflow: 'shop', stage: 'plan' }, mayGo: true } as const;
    expect(order(writes(deskWith({}, { stands, isDone: false, reason: { kind: 'asks', since: 1 } }), 1, 12), 12)).toBe('t12 says: Gripterm, not the person: the person lets you go on to the stage you have asked for.');
  });
});

describe('once it is brought', () => {
  const desk = writes(deskWith(), 12, null, 'It was slow\nand red');
  const news = messageOf(orderFor(desk, of(desk, 1)));

  it('nobody reads it once more, and who has said it stands there until the turn is over', () => {
    const after = hears(desk, 1, news);
    expect([of(after, 1).mail, of(after, 1).brought, of(after, 1).isCalled]).toStrictEqual([[], { from: 12, text: 'It was slow\nand red', since: 6000 }, true]);
    expect([1, 2].map((count) => of(hears(after, 1, ...[WORKS, RESTS].slice(0, count)), 1).brought?.from ?? null)).toStrictEqual([12, null]);
  });

  it('a turn that is under way goes on, and no other one is waited for', () => {
    const after = hears(hears(desk, 1, WORKS), 1, news);
    expect([of(after, 1).isCalled, of(after, 1).brought?.from]).toStrictEqual([false, 12]);
  });

  it('may be heard only after an answer that was given meanwhile. Then there is one more, and nobody waits for it', () => {
    const asked = hears(writes(deskWith({}, { closes: 'done' }), 1, 12), 12, WORKS);
    const answered = answers(hears(asked, 12, messageOf(orderFor(asked, of(asked, 12), true))), 12);
    expect([of(answered, 12).expects, of(answered, 12).closes]).toStrictEqual([null, 'answered']);
    const more = answers(hears(answered, 12, RESTS, WORKS), 12);
    expect(of(more, 1).owed?.map(({ answer }) => answer)).toStrictEqual(['passed', 'passed']);
    const GIVEN = 'it was given already';
    expect(() => answers(more, 12)).toThrow(GIVEN);
    expect(() => answers(answers(deskWith(), 12), 12)).toThrow(GIVEN);
    // Once it is in another conversation nobody there can hear it.
    expect(() => answers(hears(answered, 12, { kind: 'conversation', id: 'new', byThePerson: true }), 12)).toThrow(GIVEN);
  });

  it('is not lost when its program ends before a turn has begun with it: the next one hears it first, and then what else there is', () => {
    const ENDS: News = { kind: 'ended', code: 1, why: null };
    const ended = hears(writes(hears(desk, 1, news), 12, null, 'And blue'), 1, ENDS);
    expect([of(ended, 1).mail?.map(({ text }) => text), of(ended, 1).isCalled, of(ended, 1).isDone, of(ended, 1).brought]).toStrictEqual([['It was slow\nand red', 'And blue'], false, true, null]);
    // What a turn has begun with was heard, however that has ended.
    expect(of(hears(desk, 1, news, WORKS, ENDS), 1).mail).toStrictEqual([]);
    // And so it is with what Gripterm has said there.
    const typed = hears(writes(deskWith({ isReached: false }), 12, null), 1);
    const what = toTell(of(typed, 1));
    if (what === null) throw new Error('Nothing is typed.');
    const told = hears(typed, 1, { kind: 'told', what, isSent: true });
    expect([of(told, 1).mail?.[0]?.isTold, of(hears(told, 1, ENDS), 1).mail?.[0]?.isTold]).toStrictEqual([true, false]);
  });

  it('one that has begun no turn with it is at rest again', () => {
    const after = hears(desk, 1, news, { kind: 'no-turn' });
    expect([of(after, 1).isDone, of(after, 1).brought]).toStrictEqual([true, null]);
  });

  it('a question that stood there is answered with it, and the terminal does not close while it is on its way', () => {
    const opened = deskWith({}, { answers: ['passed'], expects: null, closes: 'answered', wrote: 'asked', reason: { kind: 'asks', since: 1 } });
    const written = writes(opened, 1, 12);
    expect([toClose(written), of(hears(written, 12, messageOf(orderFor(written, of(written, 12)))), 12).reason]).toStrictEqual([[], null]);
  });

  it.each<[string, { readonly isInItsTurn?: true }, Terminal['reason']]>([
    ['that was sent before it, and has begun it, answers the question that stood there', {}, null],
    ['is heard in a turn that has begun by itself, a question from before that is still one to the person', { isInItsTurn: true }, { kind: 'asks', since: 1 }],
  ])('and known only in the middle of a turn, one %s', (_what, when, reason) => {
    const goesOn = hears(writes(deskWith({}, { reason: { kind: 'asks', since: 1 } }), 1, 12), 12, WORKS);
    const brought = hears(goesOn, 12, { ...messageOf(orderFor(goesOn, of(goesOn, 12), true)), ...when }, RESTS);
    const [asked, what] = [deskWith({ ...state('working'), reason: { kind: 'asks', since: 1 } }), { news: null, mail: [] }];
    expect([of(brought, 12).mail, of(brought, 12).reason, of(hears(asked, 1, { kind: 'told', what, isSent: true, ...when }), 1).reason]).toStrictEqual([[], reason, reason]);
  });
});

describe('a program that fails with it', () => {
  it('leaves it to the line of the agent, and brings the next one again when that is said', () => {
    const failed = hears(writes(deskWith(), 1, 12), 12, { kind: 'not-brought' });
    expect(hears(failed, 12, { kind: 'not-brought' })).toBe(failed);
    const what = toTell(of(failed, 12));
    if (what === null) throw new Error('Nothing is typed.');
    expect([order(failed, 12), phraseFor(what)]).toStrictEqual([null, 'Gripterm, not the person: terminal t1 has written to you. Call read_messages.']);
    const told = hears(failed, 12, { kind: 'told', what, isSent: true }, WORKS);
    expect(order(writes(told, 1, 12, 'And this'), 12, true)).toBe('t1 brings: And this');
  });

  it('may be gone, and then everything goes as before. When it asks again it brings again', () => {
    const gone = hears(hears(writes(deskWith(), 1, 12), 12, { kind: 'not-brought' }), 12, { kind: 'reached', isSo: false });
    expect([order(gone, 12), toTell(of(gone, 12)) === null, hears(gone, 12, { kind: 'reached', isSo: false })]).toStrictEqual([null, false, gone]);
    expect(order(hears(gone, 12, { kind: 'reached', isSo: true }), 12)).toBe('t1 brings: Look at this');
    const ended = hears(writes(deskWith(), 1, 12), 12, { kind: 'ended', code: 0, why: null });
    expect([of(ended, 12).isReached, order(ended, 12)]).toStrictEqual([false, null]);
  });
});
