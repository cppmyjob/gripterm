import { afterEach, describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { learn } from '../desk/learn';
import { obey } from '../desk/obey';
import type { Terminal } from '../terminal/terminal';
import { type Lane, type Standing, laneOf } from './board';
import { NOT_YET } from './by-agents';
import { boardOf, onBoard, withBoard, withLanes } from './cards';
import type { WorkflowChange } from './edit';
import { spentBy } from './trail';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): Terminal['address'] => ({ machine: 'home', number });
const AGENT: Author = { kind: 'agent', terminal: at(1) };
const spot = (stage: string): NonNullable<Standing['at']> => ({ workflow: 'shop', stage });
const shop = (stages = '"Plan","Code","Review","Fixes",{"name":"Test","askMe":true},"PR"'): Lane => laneOf('shop', `{"people":["PM"],"stages":[${stages}]}`, undefined);
const one = (number: number, stands: Standing | undefined, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'a', folder: '/x', state: { kind: 'idle' }, since: 1, conversation: { id: `c${number}` }, isDone: true, group: 1, ...(stands === undefined ? {} : { stands }), ...over });
const WORKS = { state: { kind: 'working' } } as const;
/** Opened by the agent in the first one, or in `opener`, and at work there. */
const part = (number: number, stage: string | null, over: Partial<Terminal> = {}, opener = 1): Terminal => one(number, stage === null ? undefined : { at: spot(stage), leads: true }, { origin: { by: 'agent', number: opener, name: 'x' }, ...WORKS, ...over });
const deskOf = (...terminals: readonly Terminal[]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals }, { lanes: [shop()] });

/** What is to be told to the person beside it, the last one at the end. */
const said: string[] = [];
let clock = 50_000;
afterEach(() => { clock = 50_000; });
function does(desk: Desk, ...all: readonly (Deed | readonly [Author, Deed])[]): Desk {
  return all.reduce<Desk>((before, each) => {
    const [by, deed] = 'kind' in each ? [HERE, each] : each;
    const outcome = obey(before, { by, deed }, { now: clock, agents: ['a'] });
    if (outcome.kind === 'refused') throw new Error(outcome.why);
    if (outcome.but !== undefined && outcome.but !== NOT_YET) said.push(outcome.but);
    return outcome.desk;
  }, desk);
}
/** The words that go with these deeds. */
const saidAt = (desk: Desk, ...all: Parameters<typeof does> extends [Desk, ...infer Rest] ? Rest : never): readonly string[] => { said.length = 0; does(desk, ...all); return [...said]; };
const UNDO: Deed = { kind: 'undo' };
const puts = (number: number, stage: string): Deed => ({ kind: 'place', terminal: at(number), at: spot(stage) });
const edits = (change: WorkflowChange): Deed => ({ kind: 'change-workflow', workflow: 'shop', change });
const lets = (number: number): Deed => ({ kind: 'let-go', terminal: at(number) });
const brings = (number: number): Deed => ({ kind: 'bring-back', terminal: at(number) });
const names = (stage: string): readonly [Author, Deed] => [AGENT, { kind: 'at-stage', terminal: at(1), stage }];
const writes = (stage: string): readonly [Author, Deed] => [AGENT, { kind: 'write', terminal: at(1), to: 2, text: 'x', at: spot(stage) }];
const rests = (desk: Desk): Desk => learn(desk, at(1), { kind: 'state', state: { kind: 'idle' } }, 60_000);
/** At which stage it stands; a line that has the last word with a sign behind it. */
function where(desk: Desk, number: number): string {
  const { at: place = null, leads } = onBoard(desk, number)?.stands ?? {};
  return `${place?.stage ?? 'nowhere'}${leads === true ? '>' : ''}`;
}
const all = (desk: Desk, ...numbers: readonly number[]): readonly string[] => numbers.map((number) => where(desk, number));
const wish = { stage: 'pr', since: 200 };

describe('a step that is taken back takes along everybody who has moved because of it', () => {
  it.each<[string, WorkflowChange]>([
    ['the person is not asked any more at a stage between', { what: 'stage', stage: 'test', now: { askMe: false } }],
    ['the stage that asks is gone', { what: 'drop-stage', stage: 'test', to: null }],
    ['a stage stands higher up', { what: 'move-stage', stage: 'pr', before: 'plan' }],
  ])('a card that has gone after its agents, because of a change of its workflow: %s', (_what, change) => {
    const changed = does(deskOf(one(1, { at: spot('code') }), part(2, 'pr')), edits(change));
    expect([all(changed, 1, 2), all(does(changed, UNDO), 1, 2)]).toStrictEqual([['pr', 'pr>'], ['code', 'pr>']]);
  });

  it('a card that has gone at once to where its agents work, when it was not to go on yet. Its agent still asks', () => {
    const not = does(deskOf(one(1, { at: spot('test'), wish }), part(2, 'fixes')), { kind: 'let-on', terminal: at(1), stage: 'pr', allowed: false });
    const back = does(not, UNDO);
    expect([where(not, 1), where(back, 1), onBoard(back, 1)?.stands.wish, saidAt(not, UNDO)]).toStrictEqual(['fixes', 'test', wish, []]);
  });

  it('a card that has gone on when one of its agents was closed, also when its own agent works by then', () => {
    const desk = deskOf(one(1, { at: spot('plan') }), part(2, 'plan'), part(3, 'review'));
    const closed = does(desk, lets(2));
    const back = does(learn(closed, at(1), { kind: 'state', state: { kind: 'working' } }, 51_000), UNDO);
    expect([all(closed, 1, 3), all(back, 1, 2, 3)]).toStrictEqual([['review', 'review>'], ['plan', 'plan>', 'review>']]);
  });

  it('a line whose stage was said once more: the card has gone there with that, and does not go after it any more', () => {
    const desk = does(deskOf(one(1, { at: spot('code') }), part(2, 'review')), puts(1, 'fixes'));
    const again = does(desk, puts(2, 'review'));
    expect([desk, again, does(again, UNDO), does(again, UNDO, UNDO)].map((now) => all(now, 1, 2))).toStrictEqual([['fixes', 'review'], ['review', 'review>'], ['fixes', 'review'], ['review', 'review>']]);
  });
});

describe('a step that is taken back takes nothing back that came after it', () => {
  it.each<[string, Deed]>([['where a line is', puts(2, 'test')], ['a stage that was taken away', edits({ what: 'drop-stage', stage: 'review', to: 'fixes' })]])('the card stays where its agent has put it since: %s', (_what, step) => {
    const desk = deskOf(one(1, { at: spot('code') }, WORKS), part(2, 'review'));
    const [without, back] = [rests(does(desk, names('Plan'))), does(rests(does(desk, step, names('Plan'))), UNDO)];
    expect([all(without, 1, 2), all(back, 1, 2)]).toStrictEqual([['plan', 'review'], ['plan', 'review']]);
  });

  it('a line stays where an agent has sent it since, also when that is the same stage again', () => {
    const desk = does(deskOf(one(1, { at: spot('code') }, WORKS), part(2, 'plan')), puts(2, 'review'));
    expect([where(does(desk, UNDO), 2), ...[[writes('fixes')], [writes('fixes'), writes('review')]].flatMap((since) => [where(does(desk, ...since, UNDO), 2), ...saidAt(desk, ...since, UNDO)])])
      .toStrictEqual(['plan>', 'fixes>', '"task 2" has moved since, so it stays where it is.', 'review>', '"task 2" has moved since, so it stays where it is.']);
  });

  it('a card that was only put before another one stays where its agent has brought it back since, and so do its times', () => {
    const desk = does(deskOf(one(1, { at: spot('code'), trail: { since: 0 } }, { group: 1 }), one(5, { at: spot('code'), trail: { since: 0 } }, { group: 5 })), { kind: 'place', terminal: at(1), at: spot('code'), before: null });
    clock = 2_000_000;
    const there = does(desk, names('Review'));
    clock = 4_000_000;
    const back = does(there, names('Code'));
    clock = 5_000_000;
    const times = (after: Desk): readonly string[] => spentBy(boardOf(after).lanes, onBoard(after, 1)?.stands ?? { at: null }, clock).map(({ stage, ms, times: often }) => `${stage} ${ms / 1000} s, ${often} times`);
    expect([times(does(back, UNDO)), saidAt(back, UNDO)]).toStrictEqual([['code 3000 s, 2 times', 'review 2000 s, 1 times'], ['"task 1" has moved since, so it stays where it is.']]);
  });

  it('its agent still asks for what it has asked since: it was told to wait for that. At the very stage where it wants to go it may', () => {
    const standsOf = (after: Desk): unknown => { const { at: place, wish: asked, mayGo } = onBoard(after, 1)?.stands ?? { at: null }; return [place?.stage, asked?.stage, mayGo]; };
    const asks = (stage: string, to: string): Desk => does(deskOf(one(1, { at: spot(stage) }, WORKS)), puts(1, to), names('PR'));
    expect([asks('code', 'plan'), does(asks('code', 'plan'), UNDO), does(asks('pr', 'code'), UNDO)].map(standsOf)).toStrictEqual([['plan', 'pr', undefined], ['code', 'pr', undefined], ['pr', undefined, true]]);
    // And the step before that can still be taken back.
    const two = does(deskOf(one(1, { at: spot('plan') }, WORKS)), puts(1, 'pr'), puts(1, 'code'), names('PR'));
    clock = 90_000;
    expect(standsOf(does(two, UNDO, UNDO))).toStrictEqual(['plan', undefined, undefined]);
    // What it had asked for where the card was put back to is a matter of that stage, also when the person has said something to it since.
    const knows = does(learn(does(asks('code', 'code'), names('Fixes'), { kind: 'put-back', terminal: at(1) }), at(1), { kind: 'answered' }, 51_000), UNDO);
    expect(standsOf(knows)).toStrictEqual(['fixes', undefined, undefined]);
    // In no workflow, or in another one, nobody can say what that stage is.
    const from = (place: Standing['at']): Desk => does(withLanes(deskOf(one(1, { at: place }, WORKS)), [shop(), laneOf('blog', '{"stages":["Draft"]}', undefined)]), puts(1, 'plan'), names('PR'), UNDO);
    expect([from(null), from({ workflow: 'blog', stage: 'draft' })].map(standsOf)).toStrictEqual([[undefined, undefined, undefined], ['draft', undefined, undefined]]);
  });

  it('somebody has the old name again, also on a card that has moved since', () => {
    const desk = deskOf(one(1, { at: spot('code'), awaits: [{ who: 'PM', since: 5 }], passedAt: 5 }, WORKS));
    const moved = does(desk, edits({ what: 'rename-person', who: 'PM', name: 'Lead' }), names('Review'));
    const waits = (after: Desk): unknown => [boardOf(after).lanes[0]?.workflow?.people, where(after, 1), onBoard(after, 1)?.stands.awaits?.map(({ who }) => who)];
    expect([waits(moved), waits(does(moved, UNDO))]).toStrictEqual([[['Lead'], 'review', ['Lead']], [['PM'], 'review', ['PM']]]);
    // Somebody has waited for one of that name before, and that was another one.
    const other = does(deskOf(one(1, { at: spot('code'), awaits: [{ who: 'Lead', since: 5 }], passedAt: 5 }, WORKS)), edits({ what: 'rename-person', who: 'PM', name: 'Lead' }), UNDO);
    expect(waits(other)).toStrictEqual([['PM'], 'code', ['Lead']]);
    const both = does(deskOf(one(1, { at: spot('code'), awaits: [{ who: 'PM', since: 5 }, { who: 'Lead', since: 6 }], passedAt: 6 }, WORKS)), edits({ what: 'rename-person', who: 'PM', name: 'Lead' }), UNDO);
    expect(waits(both)).toStrictEqual([['PM'], 'code', ['PM', 'Lead']]);
  });

  it('a card of a closed terminal does not go to the last stage: closed there it would have left none', () => {
    const deleted = does(deskOf(one(1, { at: spot('pr') })), edits({ what: 'drop-stage', stage: 'pr', to: 'fixes' }), { kind: 'close', terminal: at(1) });
    const followed = does(deskOf(one(1, { at: spot('pr') }), part(2, null)), puts(2, 'code'), { kind: 'close', terminal: at(1) });
    expect([deleted, followed].map((after) => [where(after, 1), where(does(after, UNDO, UNDO), 1)])).toStrictEqual([['fixes', 'fixes'], ['code', 'code']]);
  });

  it('whoever was only a line then, and whose agent goes there by itself now, keeps its card. One that was closed for a moment is a line again', () => {
    const rested = part(2, 'code', { state: { kind: 'idle' } });
    const since = does(deskOf(one(1, { at: spot('plan') }, WORKS), rested), puts(2, 'review'), { kind: 'close', terminal: at(1) }, [{ kind: 'agent', terminal: at(2) }, { kind: 'at-stage', terminal: at(2), stage: 'Review' }]);
    expect([where(since, 2), where(does(since, UNDO, UNDO), 2), saidAt(since, UNDO, UNDO)[1]]).toStrictEqual(['review>', 'review>', '"task 2" has a card of its own by now, so it stays where it is.']);
    const back = does(deskOf(one(1, { at: spot('code') }), rested), lets(2), puts(1, 'plan'), UNDO, UNDO);
    expect(all(back, 1, 2)).toStrictEqual(['code', 'code>']);
  });

  it('whoever has got the card of a closed one keeps it, and that is said. So does the one that goes on with its work', () => {
    const desk = does(deskOf(one(1, { at: spot('code') }, WORKS), part(2, null)), puts(2, 'review'), { kind: 'close', terminal: at(1) });
    expect([where(desk, 2), where(does(desk, UNDO, UNDO), 2), saidAt(desk, UNDO, UNDO)[1]]).toStrictEqual(['review>', 'review>', '"task 2" has a card of its own by now, so it stays where it is.']);
    const on = does(deskOf(one(1, { at: spot('code') }), part(2, null)), puts(2, 'review'), { kind: 'close', terminal: at(1) }, { kind: 'go-on', terminal: at(1), fresh: false });
    expect([all(on, 10, 2), all(does(on, UNDO), 10, 2)]).toStrictEqual([['review', 'review>'], ['review', 'review>']]);
  });

  it('one that was closed and goes on in another terminal is not closed for good: the step before that is the next one', () => {
    const desk = does(deskOf(one(1, { at: spot('code') }), one(3, undefined, { group: 3 })), puts(1, 'review'), { kind: 'close', terminal: at(1) });
    const on = learn(desk, at(3), { kind: 'conversation', id: 'c1', byThePerson: true }, 51_000);
    expect([where(on, 3), where(does(on, UNDO), 3), saidAt(on, UNDO)]).toStrictEqual(['review', 'code', []]);
  });
});

it('a card does not go back to a stage that is gone from the file by now, and that is said. One that stood at such a stage already before the step stands there again', () => {
  const desk = withLanes(does(deskOf(one(1, { at: spot('plan') })), puts(1, 'code')), [shop('"Code","PR"')]);
  expect([where(does(desk, UNDO), 1), saidAt(desk, UNDO)]).toStrictEqual(['code', ['The stage where "task 1" was is not there any more, so it stays where it is.']]);
  const before = does(withLanes(deskOf(one(1, { at: spot('review') })), [shop('"Plan","PR"')]), puts(1, 'pr'));
  expect([where(does(before, UNDO), 1), saidAt(before, UNDO)]).toStrictEqual(['review', []]);
});

it('whoever is closed by mistake still asks to go on, whatever the person has done with its card before both were taken back', () => {
  const desk = deskOf(one(1, { at: spot('test'), wish }));
  const deeds: readonly Deed[] = [{ kind: 'take-off', terminal: at(1) }, { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false }, puts(1, 'plan')];
  expect([does(desk, lets(1), UNDO), ...deeds.map((deed) => does(desk, lets(1), deed, UNDO, UNDO)), does(desk, lets(1), ...deeds.slice(1, 2), brings(1))].map((now) => onBoard(now, 1)?.stands.wish)).toStrictEqual(Array.from({ length: 5 }, () => wish));
  expect(onBoard(does(desk, lets(1), puts(1, 'plan'), brings(1)), 1)?.stands.wish).toBeUndefined();
});
