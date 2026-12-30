import { describe, expect, it } from 'vitest';
import type { Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { type News, learn } from './learn';
import { toRemember, withNotesOf } from './left-behind';
import { obey } from './obey';

const [ONE, TWO, WHOLE, OTHER, NOTE] = [{ machine: 'home', number: 1 }, { machine: 'home', number: 2 }, '01a2c1a8-8e88-7ac0-9c3d-96cd844e0e18', '01a2c1a9-1111-7ac0-9c3d-96cd844e0e18', 'waits for Ben'];
const SHOP: Terminal = { address: ONE, name: 'shop', agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: WHOLE }, note: NOTE };
const deskWith = (over: Partial<Terminal> = {}, ...others: readonly Terminal[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 3, terminals: [{ ...SHOP, ...over }, ...others] });
/** One in which nobody has noted anything. */
const bare = ({ note: _none, ...terminal }: Terminal): Terminal => terminal;
function does(desk: Desk, deed: Deed): Desk {
  const outcome = obey(desk, { by: { kind: 'person', at: 'here' }, deed }, { now: 5000, agents: ['first', 'second'] });
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const hears = (desk: Desk, news: News, address = ONE): Desk => learn(desk, address, news, 6000);
/** To an older one, or to a new one. */
const goes = (desk: Desk, id: string, address = ONE): Desk => hears(desk, { kind: 'conversation', id, byThePerson: true, isOld: true }, address);
const clears = (desk: Desk, id: string): Desk => hears(desk, { kind: 'conversation', id, byThePerson: true, continues: true });
const [LET_GO, CLOSE, BACK]: readonly [Deed, Deed, Deed] = [{ kind: 'let-go', terminal: ONE }, { kind: 'close', terminal: ONE }, { kind: 'bring-back', terminal: ONE }];
const note = (words: string, terminal = ONE): Deed => ({ kind: 'note', terminal, note: words });
const LEFT = { agent: 'first', conversation: WHOLE, name: 'shop', folder: '/work', note: NOTE };

describe('what is to be remembered of a conversation', () => {
  it('is its note when the terminal is closed, also when that may still come back, and what it was', () => {
    const before = deskWith();
    const leaving = does(before, LET_GO);
    expect([toRemember(before, leaving), toRemember(leaving, does(leaving, CLOSE)), toRemember(before, does(before, CLOSE))]).toStrictEqual([[LEFT], [], [LEFT]]);
  });

  it('and when the person goes to another one there, or starts over', () => {
    const before = deskWith({ state: { kind: 'stopped', code: 0, why: null } });
    expect([toRemember(deskWith(), goes(deskWith(), OTHER)), toRemember(before, does(before, { kind: 'restart', terminal: ONE, fresh: true }))]).toStrictEqual([[LEFT], [LEFT]]);
  });

  it('is every word of the person at once, also that there is none any more. A terminal that has none and is closed says nothing about it', () => {
    const none = { ...deskWith(), terminals: [bare(SHOP)] };
    expect([toRemember(deskWith(), does(deskWith(), note('merge it'))), toRemember(deskWith(), does(deskWith(), note('')))]).toStrictEqual([[{ ...LEFT, note: 'merge it' }], [{ ...LEFT, note: null }]]);
    expect([toRemember(none, does(none, CLOSE)), toRemember(deskWith({ note: null }), { ...deskWith(), terminals: [] })]).toStrictEqual([[], []]);
  });

  it('is nothing when anything else changes, when the agent tells the rest of its number, or when it has none yet', () => {
    const [half, none] = [deskWith({ conversation: { id: WHOLE.slice(0, 29) } }), deskWith({ conversation: null })];
    expect([toRemember(deskWith(), hears(deskWith(), { kind: 'state', state: { kind: 'working' } })), toRemember(half, goes(half, WHOLE)), toRemember(none, { ...none, terminals: [] })]).toStrictEqual([[], [], []]);
  });
});

describe('a terminal comes to a conversation', () => {
  const known = (agent: string, id: string): string | null => (agent === 'first' && id === WHOLE ? NOTE : null);
  const noteAfter = (before: Desk, after: Desk, kept = known): string | null => withNotesOf(before, after, kept).terminals.at(-1)?.note ?? null;
  const nobody: Desk = { ...deskWith(), terminals: [] };
  const open = (id: string, agent = 'first'): Deed => ({ kind: 'open', name: '', agent, folder: '/work', conversation: { id, called: 'shop' } });

  it('and has its note: opened with it, or when the person goes there', () => {
    expect([noteAfter(nobody, does(nobody, open(WHOLE))), noteAfter(nobody, does(nobody, open(OTHER))), noteAfter(nobody, does(nobody, open(WHOLE, 'second')))]).toStrictEqual([NOTE, null, null]);
    for (const conversation of [null, { id: OTHER }]) { const before = deskWith({ conversation, note: null }); expect(noteAfter(before, goes(before, WHOLE))).toBe(NOTE); }
  });

  it('that another terminal has already: what stands there counts, and what was kept before that does not', () => {
    const beside = (words: string | null): Desk => deskWith({ conversation: { id: WHOLE.slice(0, 29) }, note: words }, { ...bare(SHOP), address: TWO, conversation: { id: OTHER } });
    const comes = (desk: Desk): string | null => noteAfter(desk, goes(desk, WHOLE, TWO));
    expect([comes(beside('newer')), comes(beside(null))]).toStrictEqual(['newer', null]);
  });

  it('the note of the one before waits there, also when the other one has none. To a new one it goes along: only the person takes it away', () => {
    const [before, third] = [deskWith({ conversation: { id: OTHER }, note: 'mine' }), '01a2c1aa-2222-7ac0'];
    expect([noteAfter(before, goes(before, WHOLE)), noteAfter(before, goes(before, third)), noteAfter(before, clears(before, third))]).toStrictEqual([NOTE, null, 'mine']);
    // From there to an older one it does not go: it was about what was said before.
    const cleared = clears(before, third);
    expect(noteAfter(cleared, goes(cleared, WHOLE))).toBe(NOTE);
  });

  it('one word of the person is the word at every terminal that is in the same one, also at one that may still come back', () => {
    const [two, three] = [{ ...SHOP, address: TWO }, { ...SHOP, address: { machine: 'home', number: 3 }, conversation: { id: OTHER } }];
    const all = does(deskWith({}, two, three), LET_GO);
    const [now, none] = [does(all, note('merge it', TWO)), does(all, note('', TWO))];
    expect([now, none].map((desk) => [desk.leaving?.[0]?.terminal.note, ...desk.terminals.map((one) => one.note)])).toStrictEqual([['merge it', 'merge it', NOTE], [null, null, NOTE]]);
  });

  it('what is noted before anything was said goes along to an older one, and stands beside what was noted there. Said is what the agent has worked on', () => {
    const [none, numbered] = [deskWith({ conversation: null, note: null }), hears(deskWith({ conversation: null, note: null }), { kind: 'conversation', id: OTHER })];
    const [early, fresh] = [does(none, note('mine')), does(numbered, note('mine'))];
    const worked = hears(hears(fresh, { kind: 'state', state: { kind: 'working' } }), { kind: 'state', state: { kind: 'idle' } });
    const third = '01a2c1aa-2222-7ac0';
    expect([early, fresh, worked].map((desk) => [noteAfter(desk, goes(hears(desk, { kind: 'conversation', id: OTHER }), WHOLE)), noteAfter(desk, goes(hears(desk, { kind: 'conversation', id: OTHER }), third))])).toStrictEqual([['mine \u00B7 waits for Ben', 'mine'], ['mine \u00B7 waits for Ben', 'mine'], [NOTE, null]]);
  });

  it('that has gone there while it was closed has its note too when it is brought back, and otherwise its own', () => {
    const leaving = does(deskWith({ conversation: { id: OTHER }, note: 'mine' }), LET_GO);
    const there = withNotesOf(leaving, goes(leaving, WHOLE), known);
    expect([noteAfter(there, does(there, BACK)), noteAfter(leaving, does(leaving, BACK))]).toStrictEqual([NOTE, 'mine']);
  });

  it('nothing comes when it has been there already: what the person has taken away stays away', () => {
    const [before, half] = [deskWith({ note: null }), deskWith({ note: null, conversation: { id: WHOLE.slice(0, 29) } })];
    const after = learn(before, ONE, { kind: 'state', state: { kind: 'working' } }, 6000);
    expect([withNotesOf(before, after, known) === after, noteAfter(half, goes(half, WHOLE))]).toStrictEqual([true, null]);
  });
});
