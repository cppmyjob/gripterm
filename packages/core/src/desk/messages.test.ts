import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { finishedIn, toClose } from './finished';
import { type News, learn } from './learn';
import { asksToWrite } from './links';
import { type Outcome, obey } from './obey';
import { inVain } from './owed';
import { phraseFor, toTell } from './telling';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const HERE: Author = { kind: 'person', at: 'here' };
const agentIn = (number: number): Author => ({ kind: 'agent', terminal: at(number) });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 1, conversation: { id: `c${number}` }, isDone: true, ...over });
const openedBy = (number: number, over: Partial<Terminal> = {}): Partial<Terminal> => ({ group: 1, origin: { by: 'agent', number, name: 'x' }, ...over });
const WAITS = { answers: ['passed', 'failed'], expects: ['passed', 'failed'] } as const;
/** The first has opened 12, from which it waits for an answer, and 13. Number 12 has opened 20, and number 2 stands alone. */
const DESK: Desk = {
  machine: { id: 'home', name: 'Home' }, nextNumber: 50,
  terminals: [terminal(1, { group: 1 }), terminal(12, openedBy(1, WAITS)), terminal(13, openedBy(1)), terminal(20, openedBy(12)), terminal(2)],
};
const command = (desk: Desk, deed: Deed, by: Author = HERE): Outcome => obey(desk, { by, deed }, { now: 5000, agents: ['first-agent'], guarded: { 'first-agent': new Set() } });
function does(desk: Desk, deed: Deed, by: Author = HERE): Desk {
  const outcome = command(desk, deed, by);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);
const hears = (desk: Desk, number: number, ...news: readonly News[]): Desk => news.reduce((now, one) => learn(now, at(number), one, 6000), desk);
const letter = (from: number, to: number | null, text = 'Look at this'): readonly [Deed, Author] => [{ kind: 'write', terminal: at(from), to, text }, agentIn(from)];
const writes = (desk: Desk, from: number, to: number | null, text?: string): Desk => does(desk, ...letter(from, to, text));
const times = (count: number, desk: Desk, how: (desk: Desk) => Desk): Desk => Array.from({ length: count }).reduce<Desk>((now) => how(now), desk);
const of = (desk: Desk, number: number): Terminal => { const one = desk.terminals.find(({ address }) => address.number === number); if (one === undefined) throw new Error('gone'); return one; };
const mail = (desk: Desk, number: number): readonly string[] => (of(desk, number).mail ?? []).map(({ from, text }) => `t${from}: ${text}`);
const phrase = (desk: Desk, number: number): string | null => { const what = toTell(of(desk, number)); return what === null ? null : phraseFor(what); };
/** Gripterm has sent it what there is to tell. */
const told = (desk: Desk, number: number): Desk => { const what = toTell(of(desk, number)); return what === null ? desk : hears(desk, number, { kind: 'told', what, isSent: true }); };
const [WORKS, RESTS]: readonly [News, News] = [{ kind: 'state', state: { kind: 'working' } }, { kind: 'state', state: { kind: 'idle' } }];
type Over = Extract<News, { kind: 'turn-over' }>;
const over = (more: Partial<Over> = {}): News => ({ kind: 'turn-over', how: 'words', at: 7, ...more });
const TURN: readonly News[] = [WORKS, RESTS, over()];
const reads = (desk: Desk, number: number): Desk => does(desk, { kind: 'read', terminal: at(number) }, agentIn(number));

describe('an agent writes', () => {
  it('to whoever has opened its terminal, and to those it has opened itself, as often as it likes. Each reads it once', () => {
    const desk = writes(writes(writes(DESK, 12, null, 'It is slow'), 12, 1, 'It has failed'), 1, 13);
    expect([mail(desk, 1), mail(desk, 13)]).toStrictEqual([['t12: It is slow', 't12: It has failed'], ['t1: Look at this']]);
    expect(mail(reads(desk, 1), 1)).toStrictEqual([]);
  });

  it('to nobody else: not to one beside it, not to one further down, and not when nobody has opened its terminal', () => {
    const ONLY = 'You can write to whoever has opened this terminal and to those you have opened from here, and to nobody else.';
    expect([[12, 13], [1, 20], [2, 1]].map(([from = 0, to = 0]) => why(command(DESK, ...letter(from, to))))).toStrictEqual([ONLY, ONLY, ONLY]);
    expect(why(command(DESK, ...letter(2, null)))).toBe('No agent has opened this terminal. Say in "to" which of those you mean that you have opened, for example t12.');
  });

  it('to nobody who is not there any more, and nobody else can write or read in its name', () => {
    const ended = hears(DESK, 13, { kind: 'ended', code: 0, why: null });
    expect([why(command(ended, ...letter(1, 13))), why(command(DESK, ...letter(1, 99)))]).toStrictEqual(['Nobody is in t13 any more. When there is more to do, open another terminal or tell the person.', 'Nobody is in t99 any more. When there is more to do, open another terminal or tell the person.']);
    const strange: readonly Deed[] = [{ kind: 'write', terminal: at(12), to: null, text: 'x' }, { kind: 'read', terminal: at(12) }];
    expect(strange.flatMap((deed) => [HERE, agentIn(13)].map((by) => why(command(DESK, deed, by)) === null))).toStrictEqual([false, false, false, false]);
  });

  it('something, not too much of it at once, and without signs that nobody sees', () => {
    expect([why(command(DESK, ...letter(12, null, ' \u200B '))), why(command(DESK, ...letter(12, null, 'x'.repeat(8001))))]).toStrictEqual(['Write something.', 'At most 8000 signs can go at once. Write the rest into a file and name that file here.']);
    expect(mail(writes(DESK, 12, null, 'a\u200Bb\r\nc'), 1)).toStrictEqual(['t12: ab\nc']);
    const full = times(20, DESK, (desk) => writes(desk, 12, null));
    expect(why(command(full, ...letter(12, null)))).toBe('t1 has not read your last 20 messages yet. Do not write more of them. Tell the person.');
    expect(mail(writes(reads(full, 1), 12, null), 1)).toHaveLength(1);
  });
});

describe('whoever is written to hears of it', () => {
  it('by the numbers alone, all at once, when it is at rest. What was told is not told again', () => {
    const one = writes(writes(DESK, 12, null), 12, null);
    expect(phrase(one, 1)).toBe('Gripterm, not the person: terminal t12 has written to you. Call read_messages.');
    expect(phrase(writes(one, 13, null), 1)).toBe('Gripterm, not the person: terminals t12, t13 have written to you. Call read_messages.');
    expect(phrase(hears(one, 1, { kind: 'state', state: { kind: 'working' } }), 1)).toBeNull();
    const after = told(one, 1);
    expect([phrase(after, 1), of(after, 1).isDone, mail(after, 1).length]).toStrictEqual([null, false, 2]);
    const read = hears(reads(hears(after, 1, WORKS), 1), 1, RESTS, over());
    expect([phrase(read, 1), phrase(writes(read, 12, null), 1)]).toStrictEqual([null, expect.stringContaining('t12 has written')]);
  });

  it('once more when it has not read by the end of its turn: somebody has stopped it, or it has forgotten that. Not for ever', () => {
    const first = hears(told(writes(DESK, 12, null), 1), 1, ...TURN);
    const second = hears(told(first, 1), 1, ...TURN);
    expect([phrase(first, 1) !== null, phrase(second, 1), mail(second, 1).length]).toStrictEqual([true, null, 1]);
    // Stopped by the person it hears of it when it has come to rest by itself again.
    const stopped = hears(told(writes(DESK, 12, null), 1), 1, WORKS, RESTS, over({ how: 'stopped' }));
    expect([phrase(stopped, 1), phrase(hears(stopped, 1, ...TURN), 1) !== null]).toStrictEqual([null, true]);
  });

  it('and what comes while that is on its way is told after it, and not counted as told', () => {
    const one = writes(DESK, 12, null);
    const what = toTell(of(one, 1));
    if (what === null) throw new Error('nothing to tell');
    const late = hears(does(writes(one, 13, null), { kind: 'answer', terminal: at(12), answer: 'failed' }, agentIn(12)), 1, { kind: 'told', what, isSent: true }, ...TURN);
    expect(phrase(reads(late, 1), 1)).toBe('Gripterm, not the person: terminal t12 answered: failed');
    expect(phrase(late, 1)).toContain('There are messages for you too');
  });

  it('also when the turn that begins with it was too short to be seen. A quick agent works before its line is seen to be empty', () => {
    const [wrote, late] = [writes(DESK, 12, null), { kind: 'no-turn' }] as const;
    const sent = told(wrote, 1);
    const quick = hears(told(hears(wrote, 1, RESTS), 1), 1, WORKS);
    expect([sent, hears(sent, 1, WORKS), quick].map((desk) => of(hears(desk, 1, late), 1).isDone)).toStrictEqual([true, false, false]);
    const what = toTell(of(wrote, 1));
    if (what === null) throw new Error('nothing to tell');
    // The person has stopped that turn, and it does not count as one that has come to an end by itself.
    const stopped = hears(wrote, 1, WORKS, { kind: 'told', what, isSent: true }, RESTS, over({ how: 'stopped' }));
    expect(of(hears(stopped, 1, late), 1).isDone).toBe(false);
  });

  it('when it has asked somebody itself also with a question at the end of its turn: that is mostly the same one, and it is answered then. Nobody else gets in there', () => {
    const asks = (text: string): Desk => hears(writes(hears(DESK, 12, WORKS), 12, null, text), 12, RESTS, over({ how: 'question' }));
    const replied = writes(asks('Which base?'), 1, 12);
    expect([phrase(replied, 12) !== null, phrase(writes(asks('Which base?'), 20, null), 12), phrase(writes(asks('Half of it is done.'), 1, 12), 12)]).toStrictEqual([true, null, null]);
    // The other one may be at rest again before the reply could be typed there.
    expect(phrase(hears(reads(replied, 1), 1, ...TURN), 12)).toBe(phrase(replied, 12));
    expect([replied, told(replied, 12)].map((desk) => of(desk, 12).reason?.kind)).toStrictEqual(['asks', undefined]);
  });

  it('together with an answer, so that it has to begin once only', () => {
    const both = does(writes(DESK, 12, null), { kind: 'answer', terminal: at(12), answer: 'failed' }, agentIn(12));
    expect(phrase(both, 1)).toBe('Gripterm, not the person: terminal t12 answered: failed. There are messages for you too, call read_messages.');
    expect(phrase(reads(told(both, 1), 1), 1)).toBeNull();
  });

  it('also when nobody has said a word there yet, and not where nobody knows what was said before', () => {
    const fresh = (more: Partial<Terminal>): Desk => writes({ ...DESK, terminals: DESK.terminals.map((one) => (one.address.number === 13 ? { ...one, isDone: null, ...more } : one)) }, 1, 13);
    expect([fresh({ conversation: { id: 'n', isNew: true } }), fresh({ conversation: null }), fresh({})].map((desk) => phrase(desk, 13) !== null)).toStrictEqual([true, true, false]);
  });
});

describe('what a message does to the work', () => {
  it('sets one to work again whose answer was given: another one of the same words is expected, and it closes only after that', () => {
    const answered = does({ ...DESK, terminals: DESK.terminals.map((one) => (one.address.number === 12 ? { ...one, closes: 'done' as const } : one)) }, { kind: 'answer', terminal: at(12), answer: 'failed' }, agentIn(12));
    const again = writes(answered, 1, 12, 'Test it again');
    expect([toClose(answered), toClose(again), of(again, 12).expects, of(again, 12).closes]).toStrictEqual([[at(12)], [], ['passed', 'failed'], 'done']);
    expect(inVain(again)).toStrictEqual([]);
  });

  /** Number 12 has asked the one that waits for its answer something, and rests. */
  const ASKED = hears(writes(hears(DESK, 12, WORKS), 12, null, 'Which base?'), 12, RESTS, over());
  /** Whoever was asked has read it, and has come to rest. */
  const readBy = (desk: Desk, ...end: readonly News[]): Desk => hears(reads(hears(told(desk, 1), 1, WORKS), 1), 1, RESTS, ...(end.length === 0 ? [over()] : end));

  it('whoever has written and rests has not stopped without an answer as long as a reply may come. After that it has', () => {
    expect([ASKED, hears(ASKED, 12, ...TURN), told(ASKED, 1), readBy(ASKED, over({ how: 'question' })), readBy(ASKED, over({ how: 'silent', isRefused: true }))].map((desk) => inVain(desk).length)).toStrictEqual([0, 0, 0, 0, 0]);
    // The other one has read it and has nothing to say. What it does later has nothing to do with that.
    const silent = readBy(ASKED);
    expect([inVain(silent), inVain(hears(silent, 1, WORKS))]).toStrictEqual([[at(12)], [at(12)]]);
    expect([inVain(hears(ASKED, 12, { kind: 'ended', code: 0, why: null })), inVain(hears(writes(hears(DESK, 12, WORKS), 12, null), 12, RESTS, over({ how: 'silent', isRefused: true })))]).toStrictEqual([[at(12)], [at(12)]]);
  });

  it('that it has stopped is not true any more when it was written to', () => {
    const stopped = hears(DESK, 12, { kind: 'in-vain' });
    expect([of(stopped, 1).owed, of(writes(stopped, 1, 12), 1).owed]).toStrictEqual([[{ from: 12, answer: null }], []]);
  });

  it('one that nobody waits for closes by itself only when its message was read and nobody writes back', () => {
    const alone = { ...DESK, terminals: DESK.terminals.map((one) => (one.address.number === 13 ? { ...one, closes: 'done' as const } : one)) };
    const wrote = writes(alone, 13, null);
    const readOf = (desk: Desk): Desk => reads(hears(told(desk, 1), 1, WORKS), 1);
    const read = readOf(wrote);
    const asks = hears(read, 1, RESTS, over({ how: 'question' }));
    expect([alone, wrote, hears(wrote, 13, ...TURN), read, asks, hears(asks, 1, { kind: 'answered' }, ...TURN)].map((desk) => toClose(desk).length)).toStrictEqual([1, 0, 0, 0, 0, 1]);
    // The person answers what the other one has asked them: it goes on with everything then, although nobody has seen that yet.
    expect(toClose(hears(asks, 1, { kind: 'answered' }))).toStrictEqual([]);
    // What the other one leaves running may find out what it was asked. A report is only read.
    const leaves = (text: string): Desk => hears(readOf(writes(alone, 13, null, text)), 1, { kind: 'state', state: { kind: 'background' } }, over());
    expect(['It is ready.', 'Which base?\nThere are two.', 'See http://shop.test/?all=1 for it'].map((text) => toClose(leaves(text)).length)).toStrictEqual([1, 0, 1]);
    expect(toClose(leaves('It is ready.').terminals.length === 0 ? alone : hears(readOf(writes(writes(alone, 13, null, 'Which base?'), 13, null, 'There are two.')), 1, { kind: 'state', state: { kind: 'background' } }, over()))).toStrictEqual([]);
    // Nor with a message to it that it has not read, although it was told.
    expect(toClose(hears(told(writes(alone, 1, 13), 13), 13, ...TURN))).toStrictEqual([]);
  });

  it('nor does it while a message to it waits for the person, whatever it has answered, or while one of its own does', () => {
    const held = [{ to: 13, text: 'Once more', since: 1 }];
    const withHeld = (number: number, closes: 'answered' | 'done'): Desk => ({ ...DESK, terminals: DESK.terminals.map((one) => ({ ...one, ...(one.address.number === 13 ? { closes } : {}), ...(one.address.number === number ? { held: number === 1 ? held : [{ to: 1, text: 'x', since: 1 }] } : {}) })) });
    expect([withHeld(1, 'done'), withHeld(1, 'answered'), withHeld(13, 'done')].map((desk) => toClose(desk).length)).toStrictEqual([0, 0, 0]);
  });

  it('whoever has something to read is not done yet', () => {
    expect(finishedIn(writes(DESK, 1, 13).terminals, of(DESK, 1)).map(({ address }) => address.number)).not.toContain(13);
  });

  it('is told as often as before when somebody else has written in between: only what was told is told anew', () => {
    const [one, news] = [writes(DESK, 12, null), { kind: 'turn-over', how: 'words', at: 9 }] as const;
    const what = toTell(of(one, 1));
    if (what === null) throw new Error('nothing to tell');
    // A turn that ends by itself while the phrase stands in the line changes nothing of what the phrase is about.
    expect(phrase(hears(hears(one, 1, news), 1, { kind: 'told', what, isSent: true }), 1)).toBeNull();
    expect((of(hears(one, 1, news, { kind: 'told', what, isSent: true }), 1).mail ?? []).map(({ told: often }) => often)).toStrictEqual([1]);
  });

  it('comes from nobody whose terminal is gone', () => {
    expect(why(command(DESK, { kind: 'write', terminal: at(99), to: null, text: 'x' }, agentIn(99)))).toBe('This terminal is not here any more.');
  });

  it('is forgotten when the person begins the terminal anew, and it has nothing to do with the other one from then on', () => {
    const anew = (number: number, more: Partial<Terminal> = {}): Desk => { const ended = hears(writes(DESK, 12, null), number, { kind: 'ended', code: 0, why: null }); return does({ ...ended, terminals: ended.terminals.map((one) => (one.address.number === number ? { ...one, ...more } : one)) }, { kind: 'restart', terminal: at(number), fresh: true }); };
    expect([mail(anew(1), 1), of(anew(1), 12).isApart, of(anew(12), 12).isApart, of(anew(1), 1).isApart]).toStrictEqual([[], true, true, undefined]);
    // One that has never got its first words is still the one that was opened for them.
    expect(of(anew(12, { firstWords: 'look at the plan' }), 12).isApart).toBeUndefined();
  });

  it('is forgotten when the person goes to another conversation there, and nobody writes to that one', () => {
    const goes = (number: number): Desk => hears(writes(DESK, 12, null), number, { kind: 'conversation', id: 'other', byThePerson: true });
    expect(mail(goes(1), 1)).toStrictEqual([]);
    expect([1, 12].map((number) => why(command(goes(number), ...letter(12, null))))).toStrictEqual(Array(2).fill('t1 or this terminal has gone on to another conversation, so they have nothing to do with each other any more. Tell the person.'));
  });
});

describe('an agent that writes again and again without the person', () => {
  const TEN = times(10, DESK, (desk) => reads(writes(desk, 1, 12), 12));
  const held = writes(TEN, 1, 12, 'Once more');
  const lets = (allowed: boolean): Desk => does(held, { kind: 'let-write', terminal: at(1), to: 12, allowed });

  it('has to wait for them after the tenth message to the same one. It may go on with the others, and whoever was opened may write as before', () => {
    expect([mail(held, 12), asksToWrite(held.terminals, of(held, 1))]).toStrictEqual([[], { to: 12, text: 'Once more', since: 5000 }]);
    expect(why(command(held, ...letter(1, 12)))).toBe('Your last message to t12 still waits for the person. Do not write more of them.');
    expect([mail(writes(held, 1, 13), 13).length, mail(times(12, held, (desk) => writes(desk, 12, null)), 1).length]).toStrictEqual([1, 12]);
  });

  it('goes on when they allow it, for ten more, and what has waited goes out. Or it does not', () => {
    expect([mail(lets(true), 12), asksToWrite(lets(true).terminals, of(lets(true), 1))]).toStrictEqual([['t1: Once more'], null]);
    expect([mail(lets(false), 12), asksToWrite(lets(false).terminals, of(lets(false), 1))]).toStrictEqual([[], null]);
    const nine = times(9, reads(lets(true), 12), (desk) => reads(writes(desk, 1, 12), 12));
    expect([asksToWrite(nine.terminals, of(nine, 1)), asksToWrite(writes(nine, 1, 12).terminals, of(writes(nine, 1, 12), 1))?.to]).toStrictEqual([null, 12]);
  });

  it('begins to count anew when they have said something to it, and what has waited goes out: whatever they say, it goes on with their knowledge', () => {
    const [spoken, waiting] = [TEN, held].map((desk) => hears(desk, 1, { kind: 'answered' }));
    if (spoken === undefined || waiting === undefined) throw new Error('nothing');
    expect(mail(writes(spoken, 1, 12), 12)).toHaveLength(1);
    expect([asksToWrite(waiting.terminals, of(waiting, 1)), mail(waiting, 12)]).toStrictEqual([null, ['t1: Once more']]);
    // It has been one of the next ten.
    const nine = times(9, reads(waiting, 12), (desk) => reads(writes(desk, 1, 12), 12));
    expect([asksToWrite(nine.terminals, of(nine, 1)), asksToWrite(writes(nine, 1, 12).terminals, of(writes(nine, 1, 12), 1))?.to]).toStrictEqual([null, 12]);
  });

  it('writes to all for whom something has waited then, also to one whose program has ended: it reads that when it is started again. To one that has gone on to something else, or is gone, nothing is sent', () => {
    const both = writes(times(10, held, (desk) => reads(writes(desk, 1, 13), 13)), 1, 13, 'And you');
    const says = (desk: Desk): Desk => hears(desk, 1, { kind: 'answered' });
    expect([mail(says(both), 12), mail(says(both), 13)]).toStrictEqual([['t1: Once more'], ['t1: And you']]);
    expect(mail(says(hears(both, 13, { kind: 'ended', code: 0, why: null })), 13)).toStrictEqual(['t1: And you']);
    const elsewhere = says(hears(both, 13, { kind: 'conversation', id: 'other', byThePerson: true }));
    expect([mail(elsewhere, 13), of(elsewhere, 1).held]).toStrictEqual([[], []]);
    expect(mail(says(does(both, { kind: 'close', terminal: at(13) })), 12)).toStrictEqual(['t1: Once more']);
  });

  it('opens no more than thirty terminals either, however quickly these close', () => {
    const opens: Deed = { kind: 'open', name: 'x', agent: 'first-agent', folder: '/', words: 'go', closes: true };
    const once = (desk: Desk): Desk => { const after = does(desk, opens, agentIn(2)); return does(after, { kind: 'close', terminal: at(after.nextNumber - 1) }); };
    const thirty = times(30, DESK, once);
    expect(why(command(thirty, opens, agentIn(2)))).toBe('Agents have opened 30 terminals here one after the other without a word of the person. Do not try again. Tell them.');
    expect(why(command(hears(thirty, 2, { kind: 'answered' }), opens, agentIn(2)))).toBeNull();
    // Nor can they go on for ever when each of them opens the next one and closes.
    const next = (desk: Desk): Desk => { const last = desk.nextNumber - 1; const after = does(desk, opens, agentIn(last === 20 ? 2 : last)); return last === 20 ? after : does(after, { kind: 'close', terminal: at(last) }); };
    const chain = times(30, { ...DESK, nextNumber: 21 }, next);
    const newest = chain.nextNumber - 1;
    expect([newest, why(command(chain, opens, agentIn(newest))) !== null, why(command(hears(chain, newest, { kind: 'answered' }), opens, agentIn(newest)))]).toStrictEqual([50, true, null]);
  });

  it('does not ask as long as its own program has ended: there it would have to go on first', () => {
    const ended = hears(held, 1, { kind: 'ended', code: 0, why: null });
    expect(asksToWrite(ended.terminals, of(ended, 1))).toBeNull();
  });

  it('asks no more when the one it would write to is gone', () => {
    const gone = does(held, { kind: 'close', terminal: at(12) });
    expect(asksToWrite(gone.terminals, of(gone, 1))).toBeNull();
    expect(does(held, { kind: 'let-write', terminal: at(1), to: 13, allowed: true })).toBe(held);
  });
});
