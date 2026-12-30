import { describe, expect, it } from 'vitest';
import type { Deed } from '../command/command';
import type { Reason } from '../terminal/reason';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { type News, learn } from './learn';
import { type Outcome, obey } from './obey';

const [THEN, NOW] = [100, 5000];
const ONE = { machine: 'home', number: 1 };
const IDLE: TerminalState = { kind: 'idle' };
const ASKED: Reason = { kind: 'asks', since: THEN };
const deskWith = (over: Partial<Terminal> = {}): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [{ address: ONE, name: 'shop', agent: 'first-agent', folder: '/work', state: IDLE, since: THEN, conversation: { id: 'old-one' }, ...over }] });
const state = (kind: 'background' | 'idle' | 'unclear' | 'working'): News => ({ kind: 'state', state: { kind } });
const hears = (desk: Desk, ...news: readonly News[]): Terminal | undefined => news.reduce((before, one) => learn(before, ONE, one, NOW), desk).terminals[0];
const command = (desk: Desk, deed: Deed): Outcome => obey(desk, { by: { kind: 'person', at: 'here' }, deed }, { now: NOW, agents: ['first-agent'] });
const after = (desk: Desk, deed: Deed): Terminal | undefined => { const outcome = command(desk, deed); return outcome.kind === 'done' ? outcome.desk.terminals[0] : undefined; };

describe('the reasons to come to a terminal', () => {
  it('come and go with the turns of its agent, and the same news again leaves the desk as it was', () => {
    const over: News = { kind: 'turn-over', how: 'question', at: 4000 };
    expect(hears(deskWith(), { kind: 'answered' }, over)).toMatchObject({ reason: { kind: 'asks', since: 4000 }, answered: null });
    const desk = deskWith({ reason: ASKED });
    expect(learn(desk, ONE, { kind: 'looked' }, NOW)).toBe(desk);
  });

  it('a turn lasts from the first work to the next rest, whatever is between them', () => {
    const waits: News = { kind: 'state', state: { kind: 'waiting', about: null } };
    expect([hears(deskWith(), waits), hears(deskWith(), state('working'), waits), hears(deskWith(), state('working'), state('unclear'), state('background')), hears(deskWith(), state('working'), state('idle'))].map((terminal) => terminal?.isInTurn ?? false)).toStrictEqual([false, true, false, false]);
    expect(hears(deskWith(), state('working'), { kind: 'answered' }, { kind: 'ended', code: 1, why: null })).toMatchObject({ isInTurn: false, answered: null });
  });

  it('of a conversation that is left the turn is over too', () => {
    expect(hears(deskWith({ isInTurn: true }), { kind: 'conversation', id: 'new-one', byThePerson: true })?.isInTurn).toBe(false);
  });

  it('nothing is told once more of a turn in the conversation before', () => {
    const over = (how: 'nothing' | 'shortened'): News => ({ kind: 'turn-over', how, at: 4000 });
    expect(hears(deskWith({ reason: ASKED }), { kind: 'answered' }, over('nothing'), { kind: 'conversation', id: 'new-one', byThePerson: true }, over('shortened'))?.reason).toBeNull();
  });

  it('are those of the conversation before when the person goes to another one, and not when only its number changes', () => {
    const chosen = (id: string, byThePerson?: true): News => ({ kind: 'conversation', id, ...(byThePerson === undefined ? {} : { byThePerson }) });
    const desk = deskWith({ reason: ASKED, answered: { before: ASKED } });
    expect(hears(desk, chosen('new-one', true))).toMatchObject({ reason: null, answered: null, conversation: { id: 'new-one' } });
    expect([chosen('new-one'), chosen('old-one-and-the-rest', true), chosen('old', true)].map((news) => hears(desk, news)?.reason)).toStrictEqual([ASKED, ASKED, ASKED]);
  });

  it('stay when the program is started again, but not with a fresh conversation', () => {
    const stopped = deskWith({ state: { kind: 'stopped', code: 0, why: null }, reason: ASKED, answered: { before: null }, isInTurn: true, restedSince: 7 });
    expect(after(stopped, { kind: 'restart', terminal: ONE, fresh: false })).toMatchObject({ reason: ASKED, answered: null, isInTurn: false, restedSince: 7 });
    expect(after(stopped, { kind: 'restart', terminal: ONE, fresh: true })).toMatchObject({ reason: null, answered: null, isInTurn: false, restedSince: null });
  });

  it('are taken away by the person, all but the one a look takes away, and only when they stand in the list', () => {
    const dismissed = (over: Partial<Terminal>): Reason | null | undefined => after(deskWith(over), { kind: 'dismiss', terminal: ONE })?.reason;
    expect(['asks', 'cut-off', 'command-cut-off', 'unseen'].map((kind) => dismissed({ reason: { kind: kind as Reason['kind'], since: 1 } }))).toStrictEqual([null, null, null, { kind: 'unseen', since: 1 }]);
    expect([dismissed({ reason: ASKED, state: { kind: 'working' } }), dismissed({})]).toStrictEqual([ASKED, undefined]);
  });

  it('what the person has before them they have seen, but there is nothing to see of a program that only starts', () => {
    const unseen: Reason = { kind: 'unseen', since: 1 };
    const seen = (over: Partial<Terminal>): unknown => learn(deskWith({ reason: unseen, ...over }), ONE, { kind: 'looked' }, NOW).terminals[0]?.reason;
    expect([seen({}), seen({ reason: ASKED }), seen({ state: { kind: 'starting' } })]).toStrictEqual([null, ASKED, unseen]);
  });

  it('an end that was seen is not told as unseen once more when more of its words are drawn. A question in them is', () => {
    const over = (how: 'nothing' | 'question' | 'words', at = 7): News => ({ kind: 'turn-over', how, at });
    const reasonAfter = (...news: readonly News[]): unknown => news.reduce((desk, one) => learn(desk, ONE, one, NOW), deskWith({})).terminals[0]?.reason?.kind;
    const looked: News = { kind: 'looked' };
    expect([reasonAfter(over('nothing'), over('words')), reasonAfter(over('nothing'), looked, over('words')), reasonAfter(over('nothing'), looked, over('question')), reasonAfter(over('words'), looked, over('words', 8))]).toStrictEqual(['unseen', undefined, 'asks', 'unseen']);
  });
});

describe('how long an agent is at rest', () => {
  const morning = deskWith({ state: { kind: 'starting' }, since: 4900, restedSince: THEN });

  it('goes on from the day before when it has only been started', () => {
    expect([hears(morning, state('idle')), hears(morning, state('unclear'), state('idle')), hears(morning, state('background'))].map((terminal) => [terminal?.state.kind, terminal?.since])).toStrictEqual([['idle', THEN], ['idle', THEN], ['background', NOW]]);
  });

  it('begins anew with the first turn', () => {
    expect(hears(morning, state('working'), state('idle'))).toMatchObject({ since: NOW, restedSince: null });
    expect(hears(deskWith({ state: { kind: 'starting' } }), state('idle'))?.since).toBe(NOW);
  });
});

describe('the note of the person', () => {
  const noted = (note: string, before: Partial<Terminal> = {}): string | null | undefined => after(deskWith(before), { kind: 'note', terminal: ONE, note })?.note;

  it('is one line of forty signs, and nothing takes it away', () => {
    expect([noted('  waits \n for Ben '), noted('x'.repeat(50)), noted('  ', { note: 'old' })]).toStrictEqual(['waits for Ben', 'x'.repeat(40), null]);
  });

  it('stays with another conversation', () => {
    const written = command(deskWith({ state: { kind: 'stopped', code: 0, why: null } }), { kind: 'note', terminal: ONE, note: 'waits for Ben' });
    expect(written.kind === 'done' && after(written.desk, { kind: 'restart', terminal: ONE, fresh: true })?.note).toBe('waits for Ben');
  });
});
