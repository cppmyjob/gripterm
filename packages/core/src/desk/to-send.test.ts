import { describe, expect, it } from 'vitest';
import { laneOf } from '../board/board';
import { withBoard } from '../board/cards';
import type { Author, Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import { type Desk, find } from './desk';
import { toCloseAtOnce } from './ending';
import { closingOf, hasFinished } from './finished';
import { type News, learn } from './learn';
import { type Outcome, obey } from './obey';
import { noRoom } from './room';
import { type ComesFirst, comesFirst } from './to-send';
import type { NewsOfTurns } from './turns';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const AGENT: Author = { kind: 'agent', terminal: at(1) };
const SHOP = laneOf('shop', '{"stages":["Plan",{"name":"Code","say":"/code"},"Review"]}', undefined);
const STAND = { at: { workflow: 'shop', stage: 'code' } };
const terminal = (over: Partial<Terminal> = {}, number = 1): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, isDone: true, stands: STAND, ...over });
const deskOf = (...terminals: readonly Terminal[]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals }, { lanes: [SHOP] });
const command = (desk: Desk, deed: Deed, by: Author = HERE): Outcome => obey(desk, { by, deed }, { now: 300, agents: ['first'] });
function does(desk: Desk, deed: Deed, by: Author = HERE): Desk {
  const outcome = command(desk, deed, by);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const hears = (desk: Desk, ...news: readonly News[]): Desk => news.reduce((before, one) => learn(before, at(1), one, 450), desk);
const one = (desk: Desk): Terminal => find(desk, at(1)) ?? terminal();
/** The words that wait there and what has to come before them: "now" when nothing has to. Null when none wait. */
const waits = (desk: Desk): string | null => { const { toSend = null } = one(desk); return toSend === null ? null : `${toSend.text}: ${comesFirst(one(desk)) ?? 'now'}`; };
const answer = (outcome: Outcome): unknown => (outcome.kind === 'refused' ? outcome.why : [waits(outcome.desk), outcome.effects.map((effect) => (effect.kind === 'put' ? `put ${effect.text}` : effect.kind))]);

const SEND = { kind: 'put', terminal: at(1), text: '/code SHOP-1', send: true, waits: 'stage' } as const;
const WORKS: News = { kind: 'state', state: { kind: 'working' } };
const RESTS: News = { kind: 'state', state: { kind: 'idle' } };
const over = (how: Extract<NewsOfTurns, { kind: 'turn-over' }>['how'], more: object = {}): News => ({ kind: 'turn-over', how, at: 420, ...more });
/** They were sent while it worked. */
const SENT = does(deskOf(terminal({ state: { kind: 'working' }, isInTurn: true })), SEND);

describe('words of the person for an agent', () => {
  it.each<[string, Partial<Terminal>, ComesFirst | null]>([
    ['rests', {}, null], ['rests with a command still running', { state: { kind: 'background' } }, null], ['has asked something in words, and this is the answer', { reason: { kind: 'asks', since: 1 } }, null],
    ['works', { state: { kind: 'working' } }, 'its-turn'], ['is only starting', { state: { kind: 'starting' } }, 'its-turn'], ['does something nobody can read', { state: { kind: 'unclear' } }, 'its-turn'],
    ['asks with answers to choose from', { state: { kind: 'waiting', about: null } }, 'your-answer'], ['has ended', { state: { kind: 'stopped', code: 0, why: null } }, 'its-start'], ['has something begun in its line', { begun: true }, 'your-line'],
    ['is to begin with others', { firstWords: 'Hello' }, 'its-turn'], ['has just got others', { answered: { before: null } }, 'its-turn'], ['has just heard of something', { isCalled: true }, 'its-turn'], ['has still to hear that it may go on', { stands: { ...STAND, mayGo: true } }, 'its-turn'],
  ])('go at once when that can hear them, and wait otherwise: it %s', (_name, now, first) => {
    expect(answer(command(deskOf(terminal(now)), SEND))).toStrictEqual(first === null ? [null, ['put /code SHOP-1']] : [`/code SHOP-1: ${first}`, []]);
  });

  it.each<[string, readonly News[], ComesFirst | 'now']>([
    ['with an answer', [over('words')], 'now'], ['without a word, for certain', [over('silent')], 'now'], ['when its conversation was made shorter', [over('shortened')], 'now'],
    ['and its words are not drawn yet', [over('nothing')], 'its-turn'], ['and they are drawn a moment later', [over('nothing'), RESTS, over('words')], 'now'],
    ['with a question', [over('question')], 'asked'], ['because the person has stopped it', [over('stopped')], 'stopped'], ['because its service has refused', [over('silent', { isRefused: true })], 'refused'],
    ['scrolled up', [over('nothing', { isHidden: true })], 'out-of-sight'], ['below something of its own program', [over('nothing', { isCovered: true })], 'out-of-sight'], ['and the person has come back to the end of it', [over('nothing', { isHidden: true }), RESTS, over('words')], 'now'],
    ['with a question, and so the next one that the answer has begun', [over('question'), RESTS, { kind: 'answered' }, WORKS, over('words', { at: 430 })], 'now'], ['and then with another question', [over('question'), RESTS, { kind: 'answered' }, WORKS, over('question', { at: 430 })], 'asked'],
  ])('that wait go when its turn is over, but not by themselves into something the person has to see first: it is over %s', (_name, news, first) => {
    expect(waits(hears(SENT, ...news, RESTS))).toBe(`/code SHOP-1: ${first}`);
  });

  it.each<[string, readonly News[], ComesFirst | 'now']>([
    ['it has asked them something', [over('question')], 'asked'], ['they have stopped it', [over('stopped')], 'stopped'], ['its service has refused', [over('silent', { isRefused: true })], 'refused'], ['nobody could see how its turn has ended', [over('nothing', { isHidden: true })], 'out-of-sight'],
  ])('that wait for the person go on waiting when the agent works once more by itself: %s', (_what, news, first) => {
    const later = (how: 'nothing' | 'question' | 'words'): News => over(how, { at: 430 });
    // What is drawn a moment later belongs to the same end.
    const again = hears(SENT, ...news, RESTS, WORKS, later('nothing'), RESTS, later('words'));
    expect(waits(again)).toBe(`/code SHOP-1: ${first}`);
    expect(waits(hears(again, { kind: 'answered' }, WORKS, over('words', { at: 440 }), RESTS))).toBe('/code SHOP-1: now');
    expect(waits(hears(again, { kind: 'answered' }, WORKS, over('nothing', { at: 440 }), RESTS, over('question', { at: 440 })))).toBe('/code SHOP-1: asked');
  });

  it('do not go as long as nobody has said how its turn has ended: it may go on by itself before that, or have been told No', () => {
    expect([waits(hears(SENT, RESTS)), waits(hears(SENT, RESTS, WORKS)), waits(hears(SENT, { kind: 'state', state: { kind: 'waiting', about: null } }, RESTS))]).toStrictEqual(Array.from({ length: 3 }, () => '/code SHOP-1: its-turn'));
    expect([waits(hears(SENT, RESTS, over('words'))), waits(hears(SENT, RESTS, over('question')))]).toStrictEqual(['/code SHOP-1: now', '/code SHOP-1: asked']);
    // One that has ended well is over: of the next one nobody knows that.
    expect(waits(hears(SENT, over('words'), RESTS, WORKS, RESTS))).toBe('/code SHOP-1: its-turn');
  });

  it('wait behind what the person has begun in its line: when that is taken away they can go, and when it is sent they wait for that turn too', () => {
    const begun = does(deskOf(terminal({ begun: true })), SEND);
    expect(waits(hears(begun, { kind: 'line', isBegun: false }))).toBe('/code SHOP-1: now');
    const sent = hears(begun, { kind: 'line', isBegun: false }, WORKS, { kind: 'answered' });
    expect([waits(sent), waits(hears(sent, over('words'), RESTS)), waits(hears(sent, over('question'), RESTS))]).toStrictEqual(['/code SHOP-1: its-turn', '/code SHOP-1: now', '/code SHOP-1: asked']);
  });

  it('wait one at a time. What could go at once goes, and the first ones wait on', () => {
    const next = { ...SEND, text: 'And tests', waits: 'file' } as const;
    expect(answer(command(SENT, next))).toBe('Your last words still wait. Take them back first.');
    expect(answer(command(hears(SENT, over('question'), RESTS), next))).toStrictEqual(['/code SHOP-1: asked', ['put And tests']]);
  });

  it('go now when the person says so, whatever has kept them back. That is asked of an agent that can hear them', () => {
    const now: Deed = { kind: 'send-words-now', terminal: at(1) };
    expect([hears(SENT, over('question'), RESTS), SENT, deskOf(terminal())].map((desk) => answer(command(desk, now)))).toStrictEqual([['/code SHOP-1: asked', ['put /code SHOP-1']], 'The agent is still working. Send it when its turn is over.', 'No words wait here any more.']);
    expect(answer(command(hears(SENT, over('question'), RESTS, { kind: 'words-leave', text: '/code SHOP-1' }), now))).toBe('These words are on their way to the agent already.');
  });

  it('can be taken back until they are on their way', () => {
    const back: Deed = { kind: 'take-words-back', terminal: at(1) };
    expect([SENT, hears(SENT, { kind: 'words-leave', text: '/code SHOP-1' }), deskOf(terminal())].map((desk) => answer(command(desk, back)))).toStrictEqual([[null, []], 'These words are on their way to the agent already.', 'No words wait here any more.']);
  });

  it('are gone when they have left its line. What that has not taken waits for the person, also after the next turn: it may stand there still', () => {
    const [text, rests] = ['/code SHOP-1', hears(SENT, over('words'), RESTS)];
    expect(waits(hears(rests, { kind: 'words-leave', text }, { kind: 'words-sent', text }))).toBeNull();
    const stays = hears(rests, { kind: 'words-leave', text }, { kind: 'words-stay', text, why: 'No line.' });
    expect([waits(stays), one(stays).toSend, waits(hears(stays, WORKS, over('words', { at: 430 }), RESTS))]).toStrictEqual(['/code SHOP-1: not-taken', { text, of: 'stage', endedAt: 420, refused: 'No line.' }, '/code SHOP-1: not-taken']);
    expect(one(hears(stays, { kind: 'words-leave', text })).toSend).toStrictEqual({ text, of: 'stage', endedAt: 420, isLeaving: true });
    // Others were sent at once.
    expect(hears(rests, { kind: 'words-sent', text: 'And tests' })).toBe(rests);
  });

  it('are not on their way any more when its program ends with them: the person says whether they go once more', () => {
    const ended = hears(SENT, over('words'), RESTS, { kind: 'words-leave', text: '/code SHOP-1' }, { kind: 'ended', code: 1, why: null });
    const again = hears(does(ended, { kind: 'restart', terminal: at(1), fresh: false }), RESTS);
    expect([waits(ended), waits(again), one(again).toSend?.refused]).toStrictEqual(['/code SHOP-1: its-start', '/code SHOP-1: not-taken', 'Its program has ended while they were on their way.']);
    expect([answer(command(again, { kind: 'send-words-now', terminal: at(1) })), answer(command(again, { kind: 'take-words-back', terminal: at(1) }))]).toStrictEqual([['/code SHOP-1: not-taken', ['put /code SHOP-1']], [null, []]]);
  });
});

describe('a message about places in a file', () => {
  const ABOUT = { path: '/work/plan.md', ids: [1, 2], words: 'Look at this.' };
  const NOTES = { ...SEND, text: 'Look at this.\n\n1. Line 3:\n> later\nWhen?', waits: 'remarks', remarks: ABOUT } as const;
  const put = (outcome: Outcome): unknown => (outcome.kind === 'refused' ? outcome.why : outcome.effects);

  it('has many lines, and goes with those remarks: at once, or when its agent can hear it', () => {
    const sent = [{ kind: 'put', terminal: at(1), text: NOTES.text, send: true, remarks: ABOUT }];
    expect(put(command(deskOf(terminal()), NOTES))).toStrictEqual(sent);
    const waiting = does(deskOf(terminal({ state: { kind: 'working' } })), NOTES);
    expect(one(waiting).toSend).toStrictEqual({ text: NOTES.text, of: 'remarks', remarks: ABOUT });
    const leaves: News = { kind: 'words-leave', text: NOTES.text };
    const [asked, stays] = [hears(waiting, over('question'), RESTS), hears(waiting, over('words'), RESTS, leaves, { kind: 'words-stay', text: NOTES.text, why: 'Its line is full.' })];
    expect([put(command(asked, { kind: 'send-words-now', terminal: at(1) })), one(stays).toSend]).toStrictEqual([sent, { text: NOTES.text, of: 'remarks', remarks: ABOUT, endedAt: 420, refused: 'Its line is full.' }]);
  });

  it('has up to 8000 signs, and it is said how many are too many. A sign that is a key goes into no line', () => {
    const answers = ['x'.repeat(8000), 'x'.repeat(8012), ' \n ', 'go\u001B', 'a\tb'].map((text) => put(command(deskOf(terminal()), { ...NOTES, text })));
    expect(answers).toStrictEqual([[expect.objectContaining({ kind: 'put' })], 'These notes have 12 signs too many for one message. Make them shorter, or send some of them first.', ...Array.from({ length: 3 }, () => 'These notes have signs in them that are keys. Take them away.')]);
  });
});

describe('words that wait for an agent', () => {
  const place = (stage: string): Deed => ({ kind: 'place', terminal: at(1), at: { workflow: 'shop', stage } });
  const moves = (desk: Desk): Desk => does(desk, { kind: 'at-stage', terminal: at(1), stage: 'Review' }, AGENT);

  it('go with their stage when the person puts the card at another one. When its agent does that they wait on, and so do words of their own', () => {
    expect([does(SENT, place('review')), does(SENT, place('code')), moves(SENT), does(moves(SENT), { kind: 'put-back', terminal: at(1) })].map(waits)).toStrictEqual([null, '/code SHOP-1: its-turn', '/code SHOP-1: its-turn', '/code SHOP-1: its-turn']);
    const own = does(deskOf(terminal({ state: { kind: 'working' } })), { ...SEND, text: 'The tests are missing', waits: 'not-yet' });
    expect(waits(does(own, place('review')))).toBe('The tests are missing: its-turn');
  });

  it('are for this conversation. They wait until it goes on, and not for another one', () => {
    const ended = hears(SENT, { kind: 'ended', code: 0, why: null });
    const again = (fresh: boolean): Desk => hears(does(ended, { kind: 'restart', terminal: at(1), fresh }), RESTS);
    expect([waits(ended), waits(again(false)), waits(again(true))]).toStrictEqual(['/code SHOP-1: its-start', '/code SHOP-1: now', null]);
    expect(waits(hears(SENT, { kind: 'conversation', id: 'other', byThePerson: true }))).toBeNull();
    // What it has asked before it ended is asked still, and how a turn has ended that nobody has read nobody knows any more.
    const ends = (how: 'nothing' | 'question'): Desk => hears(does(hears(SENT, over(how), RESTS, { kind: 'ended', code: 0, why: null }), { kind: 'restart', terminal: at(1), fresh: false }), RESTS);
    expect([waits(ends('question')), waits(ends('nothing'))]).toStrictEqual(['/code SHOP-1: asked', '/code SHOP-1: out-of-sight']);
  });

  it('keep their terminal: it is not finished, no agent closes it, and whoever wants its place hears why', () => {
    const own: Partial<Terminal> = { origin: { by: 'agent', number: 2, name: 'main' }, hadPerson: false, toSend: { text: 'go on', of: 'file' } };
    const [free, held] = [{ ...own, toSend: null }, own].map((its) => [terminal(its), terminal({}, 2)]);
    const end: Deed = { kind: 'end', terminal: at(2), other: 1, when: 'now' };
    const all = [free, held].map((both = []) => {
      const wanted = both.map((each) => (each.origin === undefined ? each : { ...each, closes: 'now' as const }));
      const [first = terminal()] = both;
      return [hasFinished(both, first), closingOf(wanted, wanted[0] ?? first), toCloseAtOnce(deskOf(...wanted)).length, command(deskOf(...both), end, { kind: 'agent', terminal: at(2) }).kind];
    });
    expect(all).toStrictEqual([[true, 'wanted', 1, 'done'], [false, null, 0, 'refused']]);
    expect(noRoom(deskOf(terminal({}, 2), ...Array.from({ length: 8 }, (_, more) => terminal(own, more + 3))))).toContain('"task 3" has words of the person to hear');
  });

  it('a command that its agent does not know begins no turn, so nothing waits for the end of one', () => {
    const [starts, taken, thrown]: readonly [Desk, News, News] = [deskOf(terminal({ firstWords: '/none' })), { kind: 'words-taken' }, { kind: 'unknown-command', words: '/none' }];
    const first = does(hears(starts, taken), SEND);
    expect([waits(first), waits(hears(first, thrown))]).toStrictEqual(['/code SHOP-1: its-turn', '/code SHOP-1: now']);
    // It may say so before it is there.
    expect(answer(command(hears(starts, thrown, taken), SEND))).toStrictEqual([null, ['put /code SHOP-1']]);
  });

  it('first words that do something and begin no turn hold nobody up', () => {
    const [starts, none]: readonly [Desk, News] = [deskOf(terminal({ firstWords: '/add-dir ../shop' })), { kind: 'no-turn' }];
    const first = does(hears(starts, { kind: 'words-taken' }), SEND);
    expect([waits(first), waits(hears(first, none))]).toStrictEqual(['/code SHOP-1: its-turn', '/code SHOP-1: now']);
    // A turn that they have begun is none of these, however long it takes.
    const works = hears(first, WORKS);
    expect([hears(works, none) === works, waits(hears(works, over('question'), RESTS, none))]).toStrictEqual([true, '/code SHOP-1: asked']);
  });
});
