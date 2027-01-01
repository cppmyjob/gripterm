import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { type News, learn } from '../desk/learn';
import { whyCome } from '../desk/messages';
import { type Outcome, obey } from '../desk/obey';
import { callsSince, needsThePerson, reasonShown } from '../terminal/reason';
import type { Terminal } from '../terminal/terminal';
import { type Standing, laneOf } from './board';
import { boardOf, withBoard } from './cards';
import { turnOf } from './turn';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const SHOP = laneOf('shop', '{"people":["PM","QA"],"stages":["Plan","Code","PR"]}', undefined);
const PLAN = { workflow: 'shop', stage: 'plan' };
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, stands: { at: PLAN }, ...over });
const deskOf = (...terminals: readonly Terminal[]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals }, { lanes: [SHOP] });
const command = (desk: Desk, deed: Deed, now: number): Outcome => obey(desk, { by: HERE, deed }, { now, agents: ['first'] });
function does(desk: Desk, now: number, ...deeds: readonly Deed[]): Desk {
  return deeds.reduce((before, deed) => { const outcome = command(before, deed, now); if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome.desk; }, desk);
}
const waits = (number: number, who: string): Deed => ({ kind: 'wait-for', terminal: at(number), who, isOver: false });
const isOver = (number: number, who: string): Deed => ({ kind: 'wait-for', terminal: at(number), who, isOver: true });
const puts = (number: number, stage: string | null, who?: string | null): Deed => ({ kind: 'place', terminal: at(number), at: stage === null ? null : { ...PLAN, stage }, ...(who === undefined ? {} : { who }) });
const hears = (desk: Desk, number: number, now: number, ...news: readonly News[]): Desk => news.reduce((before, one) => learn(before, at(number), one, now), desk);
const ASKS = { state: { kind: 'idle' }, reason: { kind: 'asks', since: 200 } } as const;
const one = (desk: Desk, number = 1): Terminal | undefined => desk.terminals.find(({ address }) => address.number === number);
const awaited = ({ awaits = [] }: Partial<Standing> = {}): string => awaits.map(({ who, since }) => `${who} ${since}`).join(', ');
/** What the list says of it: whom it waits for, or why it calls. */
function says(desk: Desk, number = 1): string {
  const found = one(desk, number);
  if (found === undefined) return 'gone';
  const [turn, reason] = [turnOf(desk, found), whyCome(desk, found)];
  const shown = { ...found, reason, turn };
  expect(callsSince(shown) !== null).toBe(needsThePerson(shown) || reasonShown(shown) !== null);
  if (turn !== null) return `waits for ${turn.map(({ who }) => who).join(' and ')}`;
  return `${needsThePerson(shown) ? 'calls: ' : ''}${reasonShown(shown)?.kind ?? found.state.kind}`;
}

describe('whom the person waits for', () => {
  it('is said one after the other, and taken back one by one. Whoever takes part is called as the workflow calls them', () => {
    const two = does(does(deskOf(terminal(1)), 300, waits(1, ' pm ')), 400, waits(1, 'release 2'));
    expect([awaited(one(two)?.stands), awaited(one(does(two, 500, isOver(1, 'PM')))?.stands), one(does(two, 500, isOver(1, 'PM'), isOver(1, 'Release 2')))?.stands]).toStrictEqual(['PM 300, release 2 400', 'release 2 400', { at: PLAN }]);
    expect(does(two, 500, isOver(1, 'QA'))).toBe(two);
  });

  it.each([['', 'Say whom or what it waits for.'], ['x'.repeat(49), 'What it waits for has at most 48 signs.'], ['a\nb', 'What it waits for has to be one line.']])('cannot be %o', (who, why) => {
    expect([waits(1, who), puts(1, 'code', who)].map((deed) => command(deskOf(terminal(1)), deed, 300))).toStrictEqual([{ kind: 'refused', why }, { kind: 'refused', why }]);
  });

  it('is somebody else when the card goes to another column, and nobody in that of the person', () => {
    const two = does(deskOf(terminal(1)), 300, waits(1, 'PM'), waits(1, 'QA'));
    expect(awaited(one(does(two, 400, puts(1, 'code', 'release 2')))?.stands)).toBe('release 2 400, QA 300');
    // The other one of the two is the first now, and it is waited for as long as before.
    expect(awaited(one(does(two, 400, puts(1, 'plan', 'qa')))?.stands)).toBe('QA 300');
    expect(awaited(one(does(two, 400, puts(1, 'plan', 'PM')))?.stands)).toBe('PM 300, QA 300');
    expect(one(does(two, 400, puts(1, 'code', null)))?.stands).toStrictEqual({ at: { ...PLAN, stage: 'code' }, trail: { since: 400 } });
    // Only to another stage: that says nothing of them. In no workflow one can wait too.
    expect([awaited(one(does(two, 400, puts(1, 'code')))?.stands), awaited(one(does(two, 400, puts(1, null)))?.stands)]).toStrictEqual(['PM 300, QA 300', 'PM 300, QA 300']);
  });

  it('is taken back like any other step', () => {
    const before = deskOf(terminal(1));
    const after = does(before, 300, waits(1, 'PM'), puts(1, 'code', 'QA'));
    const once = does(after, 400, { kind: 'undo' });
    expect([awaited(one(once)?.stands), one(once)?.stands?.at, one(does(once, 400, { kind: 'undo' }))?.stands]).toStrictEqual(['PM 300', PLAN, { at: PLAN, trail: { since: 400 } }]);
    // It has been answered meanwhile, so that step is no more what it was.
    const moved = withBoard(does(before, 300, waits(1, 'PM')), {});
    expect(command({ ...moved, terminals: [terminal(1)] }, { kind: 'undo' }, 400)).toMatchObject({ kind: 'done', but: '"task 1" has moved since, so it stays where it is.' });
  });

  it('is said of the work, so with a terminal below another one it is the card of that one', () => {
    const desk = deskOf(terminal(1, { group: 1 }), terminal(2, { group: 1, stands: { at: null } }));
    expect(does(desk, 300, waits(2, 'PM')).terminals.map(({ stands }) => awaited(stands))).toStrictEqual(['PM 300', '']);
  });

  it('is of a terminal that is there', () => {
    expect([waits(7, 'PM'), { ...waits(1, 'PM'), terminal: { machine: 'office', number: 1 } } as Deed].map((deed) => command(deskOf(terminal(1)), deed, 300))).toStrictEqual([{ kind: 'refused', why: 'This terminal is not here any more.' }, { kind: 'refused', why: 'This terminal is not here any more.' }]);
  });
});

describe('as long as somebody else has the turn', () => {
  it('nothing calls that was said before, and the list says whom it waits for', () => {
    const said: readonly Partial<Terminal>[] = [{}, ASKS, { reason: { kind: 'unseen', since: 200 } }, { state: { kind: 'waiting', about: null }, since: 200 }, { ...ASKS, state: { kind: 'background' } }];
    expect(said.map((over) => says(deskOf(terminal(1, over))))).toStrictEqual(['idle', 'calls: asks', 'unseen', 'calls: waiting', 'calls: asks']);
    expect(said.map((over) => says(does(deskOf(terminal(1, over)), 300, waits(1, 'PM'))))).toStrictEqual(Array.from({ length: 5 }, () => 'waits for PM'));
    // The person has it back when nobody is waited for.
    expect(says(does(deskOf(terminal(1, ASKS)), 300, waits(1, 'PM'), isOver(1, 'PM')))).toBe('calls: asks');
  });

  it('the agent goes on with its work, and nobody takes the own words of its program and of Gripterm for theirs', () => {
    const said: readonly Partial<Terminal>[] = [
      { state: { kind: 'working' } }, { state: { kind: 'background' } }, { state: { kind: 'starting' } }, { state: { kind: 'unclear' } }, { state: { kind: 'stopped', code: 0, why: null } },
      { reason: { kind: 'cut-off', since: 200 } }, { reason: { kind: 'command-cut-off', since: 200 } },
    ];
    expect(said.map((over) => says(does(deskOf(terminal(1, over)), 300, waits(1, 'PM'))))).toStrictEqual(['working', 'background', 'starting', 'unclear', 'stopped', 'cut-off', 'command-cut-off']);
    const asksToWrite = deskOf(terminal(1, { ...ASKS, held: [{ to: 2, text: 'x', since: 200 }] }), terminal(2));
    expect(says(does(asksToWrite, 300, waits(1, 'PM')))).toBe('calls: writes-on');
  });

  it('whatever is new calls again: a question, an answer, and a second question right after the first', () => {
    const passed = does(deskOf(terminal(1, ASKS)), 300, waits(1, 'PM'));
    const works = hears(passed, 1, 400, { kind: 'answered' }, { kind: 'state', state: { kind: 'working' } });
    expect(says(works)).toBe('working');
    const rests = (how: 'question' | 'words'): Desk => hears(works, 1, 500, { kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how, at: 500 });
    expect([says(rests('question')), says(rests('words')), says(hears(rests('words'), 1, 600, { kind: 'looked', isComing: true }))]).toStrictEqual(['calls: asks', 'unseen', 'waits for PM']);
    // Said once more it is passed on too, although they were waited for already.
    expect(says(does(rests('question'), 600, waits(1, 'PM')))).toBe('waits for PM');

    const asked = does(deskOf(terminal(1, { state: { kind: 'waiting', about: 'one' }, since: 200 })), 300, waits(1, 'PM'));
    expect([says(asked), says(hears(asked, 1, 400, { kind: 'state', state: { kind: 'waiting', about: 'two' } })), says(hears(asked, 1, 400, { kind: 'asks-anew' }))]).toStrictEqual(['waits for PM', 'calls: waiting', 'calls: waiting']);
    // For the list it waits as long as before, and the next work begins with nothing of that.
    const second = hears(asked, 1, 400, { kind: 'asks-anew' });
    expect([one(second)?.since, one(second)?.asked, one(hears(second, 1, 500, { kind: 'state', state: { kind: 'working' } }))?.asked]).toStrictEqual([200, 400, null]);
    expect(hears(works, 1, 500, { kind: 'asks-anew' })).toBe(works);
  });

  it('those below another one have said it for them too, but are free when they have said nothing', () => {
    const desk = does(deskOf(terminal(1, { group: 1 }), terminal(2, { ...ASKS, group: 1, stands: { at: null } }), terminal(3, { group: 1, stands: { at: null } })), 300, waits(1, 'PM'));
    expect([1, 2, 3].map((number) => says(desk, number))).toStrictEqual(['waits for PM', 'waits for PM', 'idle']);
    const anew = { ...desk, terminals: desk.terminals.map((each) => (each.address.number === 3 ? { ...each, reason: { kind: 'asks', since: 400 } as const } : each)) };
    expect([1, 2, 3].map((number) => says(anew, number))).toStrictEqual(['waits for PM', 'waits for PM', 'calls: asks']);
  });
});

describe('a card whose terminal is closed', () => {
  const closed = (...deeds: readonly Deed[]): Desk => does(does(deskOf(terminal(1, { stands: { at: { ...PLAN, stage: 'pr' } } })), 300, waits(1, 'PM'), { kind: 'close', terminal: at(1) }), 400, ...deeds);
  const left = (desk: Desk): readonly string[] => boardOf(desk).closed.map(({ stands }) => `${stands.at?.stage ?? '-'} ${awaited(stands)}`);

  it('stays also at the last stage, or in no workflow, as long as somebody is waited for', () => {
    expect([left(closed()), left(does(does(deskOf(terminal(1)), 300, puts(1, null, 'PM')), 400, { kind: 'close', terminal: at(1) }))]).toStrictEqual([['pr PM 300'], ['- PM 300']]);
  });

  it('stays when nobody is waited for any more, and with one more step that is taken back', () => {
    const [two, free] = [closed(waits(1, 'QA')), closed(isOver(1, 'PM'))];
    expect([left(two), left(does(two, 500, isOver(1, 'PM'))), left(free), left(does(free, 500, { kind: 'undo' }))]).toStrictEqual([['pr PM 300, QA 400'], ['pr QA 400'], ['pr '], ['pr PM 300']]);
  });

  it('that stands in no workflow may be handed to somebody else there', () => {
    const loose = does(does(deskOf(terminal(1)), 300, puts(1, null, 'PM')), 400, { kind: 'close', terminal: at(1) });
    expect([left(does(loose, 500, puts(1, null, 'QA'))), left(does(loose, 500, puts(1, null, null)))]).toStrictEqual([['- QA 500'], ['- ']]);
  });
});
