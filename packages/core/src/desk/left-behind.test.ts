import { describe, expect, it } from 'vitest';
import type { Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { type News, learn } from './learn';
import { leftOn, withNotesOf } from './left-behind';
import { obey } from './obey';

const [ONE, WHOLE, OTHER, NOTE] = [{ machine: 'home', number: 1 }, '01a2c1a8-8e88-7ac0-9c3d-96cd844e0e18', '01a2c1a9-1111-7ac0-9c3d-96cd844e0e18', 'waits for Ben'];
const deskWith = (over: Partial<Terminal> = {}): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [{ address: ONE, name: 'shop', agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: WHOLE }, note: NOTE, ...over }] });
function does(desk: Desk, deed: Deed): Desk {
  const outcome = obey(desk, { by: { kind: 'person', at: 'here' }, deed }, { now: 5000, agents: ['first', 'second'] });
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const goes = (desk: Desk, id: string): Desk => learn(desk, ONE, { kind: 'conversation', id, byThePerson: true } satisfies News, 6000);
const LEFT = { agent: 'first', conversation: WHOLE, name: 'shop', folder: '/work', note: NOTE };

describe('a conversation is left', () => {
  it('when its terminal is closed, also when that may still come back, and with what was noted there and what it was', () => {
    const before = deskWith();
    const leaving = does(before, { kind: 'let-go', terminal: ONE });
    expect([leftOn(before, leaving), leftOn(leaving, does(leaving, { kind: 'close', terminal: ONE })), leftOn(before, does(before, { kind: 'close', terminal: ONE }))]).toStrictEqual([[LEFT], [], [LEFT]]);
  });

  it('when the person goes to another one there, or starts over', () => {
    const before = deskWith({ state: { kind: 'stopped', code: 0, why: null } });
    expect([leftOn(deskWith(), goes(deskWith(), OTHER)), leftOn(before, does(before, { kind: 'restart', terminal: ONE, fresh: true }))]).toStrictEqual([[LEFT], [LEFT]]);
  });

  it('and that nothing is noted is told too: the person may have taken it away', () => {
    expect(leftOn(deskWith({ note: null }), { ...deskWith(), terminals: [] })).toStrictEqual([{ ...LEFT, note: null }]);
  });

  it('not when anything else changes, when the agent tells the rest of its number, or when nothing was said', () => {
    const [half, none] = [deskWith({ conversation: { id: WHOLE.slice(0, 29) } }), deskWith({ conversation: null })];
    expect([leftOn(deskWith(), does(deskWith(), { kind: 'note', terminal: ONE, note: 'new' })), leftOn(half, goes(half, WHOLE)), leftOn(none, { ...none, terminals: [] })]).toStrictEqual([[], [], []]);
  });
});

describe('a terminal comes to a conversation', () => {
  const known = (agent: string, id: string): string | null => (agent === 'first' && id === WHOLE ? NOTE : null);
  const noteAfter = (before: Desk, after: Desk): string | null => withNotesOf(before, after, known).terminals[0]?.note ?? null;
  const nobody: Desk = { ...deskWith(), terminals: [] };
  const open = (id: string, agent = 'first'): Deed => ({ kind: 'open', name: '', agent, folder: '/work', conversation: { id, called: 'shop' } });

  it('and has its note: opened with it, or when the person goes there', () => {
    expect([noteAfter(nobody, does(nobody, open(WHOLE))), noteAfter(nobody, does(nobody, open(OTHER))), noteAfter(nobody, does(nobody, open(WHOLE, 'second')))]).toStrictEqual([NOTE, null, null]);
    for (const conversation of [null, { id: OTHER }]) { const before = deskWith({ conversation, note: null }); expect(noteAfter(before, goes(before, WHOLE))).toBe(NOTE); }
  });

  it('the note of the conversation before waits there, and one that has none of its own keeps it: it is about the terminal too', () => {
    const before = deskWith({ conversation: { id: OTHER }, note: 'mine' });
    expect([noteAfter(before, goes(before, WHOLE)), noteAfter(before, goes(before, '01a2c1aa-2222-7ac0'))]).toStrictEqual([NOTE, 'mine']);
  });

  it('what is noted before there was any conversation stays, and so does the note of one that is brought back', () => {
    const before = deskWith({ conversation: null, note: 'mine' });
    const leaving = does(deskWith({ note: 'newer' }), { kind: 'let-go', terminal: ONE });
    expect([noteAfter(before, goes(before, WHOLE)), noteAfter(leaving, does(leaving, { kind: 'bring-back', terminal: ONE }))]).toStrictEqual(['mine', 'newer']);
  });

  it('nothing comes when it has been there already: what the person has taken away stays away', () => {
    const [before, half] = [deskWith({ note: null }), deskWith({ note: null, conversation: { id: WHOLE.slice(0, 29) } })];
    const after = learn(before, ONE, { kind: 'state', state: { kind: 'working' } }, 6000);
    expect([withNotesOf(before, after, known) === after, noteAfter(half, goes(half, WHOLE))]).toStrictEqual([true, null]);
  });
});
