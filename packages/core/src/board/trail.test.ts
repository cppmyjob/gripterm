import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { learn } from '../desk/learn';
import { obey } from '../desk/obey';
import type { Terminal } from '../terminal/terminal';
import { type Standing, laneOf } from './board';
import { boardOf, onBoard, withBoard, withLanes } from './cards';
import { spentBy } from './trail';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const AGENT: Author = { kind: 'agent', terminal: at(1) };
const fileOf = (...stages: readonly string[]): string => JSON.stringify({ people: ['PM', 'QA'], stages: stages.map((name) => ({ name })) });
const SHOP = laneOf('shop', fileOf('Plan', 'Code', 'Review', 'Fixes', 'PR'), undefined);
const BLOG = laneOf('blog', fileOf('Draft', 'Facts'), undefined);
const ONE: Terminal = { address: at(1), name: 'task 1', agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 0, conversation: { id: 'c1' }, isDone: true };
const EMPTY = withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [ONE] }, { lanes: [BLOG, SHOP] });
/** A day: so many seconds after the thing before something is done. */
interface Day { readonly desk: Desk; readonly now: number }
type Act = readonly [seconds: number, deed: Deed, by?: Author];
function goes({ desk, now }: Day, ...acts: readonly Act[]): Day {
  return acts.reduce((day, [seconds, deed, by = HERE]) => {
    const then = day.now + seconds * 1000;
    const outcome = obey(day.desk, { by, deed }, { now: then, agents: ['first'] });
    if (outcome.kind === 'refused') throw new Error(outcome.why);
    return { desk: outcome.desk, now: then };
  }, { desk, now });
}
const day = (...acts: readonly Act[]): Day => goes({ desk: EMPTY, now: 0 }, ...acts);
const puts = (stage: string | null, who?: string | null, workflow = 'shop'): Deed => ({ kind: 'place', terminal: at(1), at: stage === null ? null : { workflow, stage }, ...(who === undefined ? {} : { who }) });
const waits = (who: string, isOver = false): Deed => ({ kind: 'wait-for', terminal: at(1), who, isOver });
const UNDO: Deed = { kind: 'undo' };
const standing = (desk: Desk, number: number): Standing => onBoard(desk, number)?.stands ?? { at: null };
/** "plan 60", "code 120 x2 PM 90 (others) 40": how many seconds it was there by then, how often, and for whom the person has waited there. */
const ORDER = ['draft', 'plan', 'code', 'review', 'fixes', 'pr'];
const spent = ({ desk, now }: Day, later = 0, number = 1): string => spentBy(boardOf(desk).lanes, standing(desk, number), now + later * 1000)
  .toSorted((one, other) => ORDER.indexOf(one.stage) - ORDER.indexOf(other.stage))
  .map(({ stage, ms, times, waited = [] }) => [`${stage} ${ms / 1000}`, ...(times === 1 ? [] : [`x${times}`]), ...waited.map((one) => `${one.who === '' ? '(others)' : one.who} ${one.ms / 1000}`)].join(' ')).join(', ');

describe('the time of a card', () => {
  it('is counted at each stage, and how often it was there. Where it stands it goes on', () => {
    const work = day([0, puts('plan')], [60, puts('code')], [120, puts('review')], [40, puts('fixes')], [50, puts('review')]);
    expect([spent(work), spent(work, 45)]).toStrictEqual(['plan 60, code 120, review 40 x2, fixes 50', 'plan 60, code 120, review 85 x2, fixes 50']);
    // Its agent moves it in the same way, and no news without a move changes anything.
    const after = goes(work, [70, { kind: 'at-stage', terminal: at(1), stage: 'PR' }, AGENT]);
    expect(spent({ ...after, desk: learn(after.desk, at(1), { kind: 'state', state: { kind: 'working' } }, after.now + 5000) }, 10)).toBe('plan 60, code 120, review 110 x2, fixes 50, pr 10');
  });

  it.each<[string, readonly Act[], string]>([
    ['it was never at a stage that it has only passed', [[0, puts('plan')], [60, puts('code')], [20, puts('review')]], 'plan 60, review 0'],
    ['not even at the first one', [[0, puts('plan')], [29, puts('code')]], 'code 0'],
    ['it has never left where it is back soon', [[0, puts('plan')], [60, puts('code')], [20, puts('plan')]], 'plan 80'],
    ['also over two others', [[0, puts('plan')], [60, puts('code')], [10, puts('review')], [10, puts('plan')]], 'plan 80'],
    ['later it comes for another time', [[0, puts('plan')], [60, puts('code')], [30, puts('plan')]], 'plan 60 x2, code 30'],
    ['so it does when it was somewhere between', [[0, puts('plan')], [60, puts('code')], [40, puts('review')], [5, puts('code')], [5, puts('plan')]], 'plan 60 x2, code 50'],
  ])('%s', (_what, acts, wanted) => {
    expect(spent(day(...acts))).toBe(wanted);
  });

  it('begins anew in another workflow, and when it was in none for a moment. A new task begins in the same way', () => {
    const before = day([0, puts('plan')], [60, puts('code')], [60, waits('PM')]);
    expect([spent(goes(before, [60, puts('draft', undefined, 'blog')]), 40), spent(goes(before, [60, puts(null)], [5, puts('code')]), 40)]).toStrictEqual(['draft 40 PM 40', 'code 40 PM 40']);
    expect(spent(goes(before, [60, puts(null)]))).toBe('');
  });

  it('loses nothing when its stage, or the whole file, is gone for a while', () => {
    const before = day([0, puts('plan')], [60, puts('code')]);
    const without = (...stages: readonly string[]): Day => ({ desk: withLanes(before.desk, [BLOG, ...(stages.length === 0 ? [] : [laneOf('shop', fileOf(...stages), SHOP)])]), now: before.now });
    expect([spent(without(), 30), spent(without('Plan', 'PR'), 30)]).toStrictEqual(['plan 60, code 30', 'plan 60, code 30']);
    // The person takes the stage away, and says where the cards go.
    const gone = goes(before, [60, { kind: 'change-workflow', workflow: 'shop', change: { what: 'drop-stage', stage: 'code', to: 'review' } }]);
    expect([spent(gone, 10), spent(goes(gone, [45, UNDO]), 5)]).toStrictEqual(['plan 60, code 60, review 10', 'plan 60, code 110']);
  });

  it('is as it was before, when that is taken back or the card is put back: the step has never been', () => {
    const before = day([0, puts('plan')], [60, puts('code')], [100, puts('review')]);
    expect([spent(before), spent(goes(before, [300, UNDO]), 20)]).toStrictEqual(['plan 60, code 100, review 0', 'plan 60, code 420']);
    const moved = goes(before, [50, { kind: 'at-stage', terminal: at(1), stage: 'PR' }, AGENT]);
    expect(spent(goes(moved, [200, { kind: 'put-back', terminal: at(1) }]), 10)).toBe('plan 60, code 100, review 260');
  });

  it('tells that somebody has moved the card since, also when it is where it was again. Then no older step is taken back', () => {
    const says = (stage: string): Act => [40, { kind: 'at-stage', terminal: at(1), stage }, AGENT];
    const undoes = ({ desk, now }: Day): string | null => { const outcome = obey(desk, { by: HERE, deed: UNDO }, { now: now + 1000, agents: ['first'] }); return outcome.kind === 'done' ? outcome.but ?? null : outcome.why; };
    const before = day([0, puts('review')], [60, waits('PM')]);
    const MOVED = '"task 1" has moved since, so it stays where it is.';
    expect([undoes(before), undoes(goes(before, says('Fixes'), says('Review'))), undoes(goes(before, [20, { kind: 'at-stage', terminal: at(1), stage: 'Fixes' }, AGENT], [5, { kind: 'at-stage', terminal: at(1), stage: 'Review' }, AGENT]))]).toStrictEqual([null, MOVED, MOVED]);
    // To name the stage where it stands is no move, and neither is a step that was taken back.
    expect([undoes(goes(before, says('Review'))), undoes(goes(before, [40, puts('pr')], [40, UNDO]))]).toStrictEqual([null, null]);
    // It is the same with the cards that a change of the workflow has moved.
    const dropped = goes(before, [60, { kind: 'change-workflow', workflow: 'shop', change: { what: 'drop-stage', stage: 'review', to: 'fixes' } }]);
    expect([spent(goes(dropped, [60, UNDO])), spent(goes(dropped, says('PR'), says('Fixes'), [60, UNDO]))]).toStrictEqual(['review 180 PM 120', 'review 120 PM 60, fixes 100 x2 PM 100, pr 40 PM 40']);
  });

  it('goes on while its terminal is closed, and in the one that goes on with its work', () => {
    const closed = goes(day([0, puts('plan')], [60, puts('code')]), [40, { kind: 'close', terminal: at(1) }]);
    expect(spent(closed, 500)).toBe('plan 60, code 540');
    const again = goes(closed, [1000, { kind: 'go-on', terminal: at(1), fresh: false }]);
    expect([spent(again, 0, 2), again.desk.terminals.map(({ address }) => address.number)]).toStrictEqual(['plan 60, code 1040', [2]]);
    // The one that is leaving may come back, and knows it too.
    expect(spent(goes(day([0, puts('plan')]), [40, { kind: 'let-go', terminal: at(1) }], [5, puts('code')], [3, { kind: 'bring-back', terminal: at(1) }]), 10)).toBe('plan 45, code 13');
  });

  it('is that of the whole work: one that stands below another has none, until it goes on with that alone', () => {
    const before = day([0, puts('plan')]);
    const works = { ...before, desk: learn(before.desk, at(1), { kind: 'state', state: { kind: 'working' } }, before.now) };
    const { desk, now } = goes(works, [60, { kind: 'open', name: 'x', agent: 'first', folder: '/work', words: 'go', at: { workflow: 'shop', stage: 'code' } }, AGENT]);
    expect([spent({ desk, now }), standing(desk, 2).trail]).toStrictEqual(['plan 60', undefined]);
    const alone = goes({ desk, now }, [10, { kind: 'close', terminal: at(1) }]);
    expect([spent(alone, 30), spent(alone, 30, 2)]).toStrictEqual(['plan 100', 'code 30']);
  });

  it('does not grow with every move, and a clock that is set back makes none shorter than nothing', () => {
    const round = ['code', 'review', 'fixes'].map((stage): Act => [40, puts(stage)]);
    const size = (rounds: number): number => JSON.stringify(standing(day(...Array.from({ length: rounds }, () => round).flat()).desk, 1)).length;
    expect(size(200) - size(2)).toBeLessThan(20);
    expect([spent(day([0, puts('plan')]), -50), spent(day([100, puts('plan')], [60, waits('PM')], [-90, puts('code')]), -500)]).toStrictEqual(['plan 0', 'code 0']);
  });
});

describe('how long the person has waited for somebody', () => {
  it('is counted at each stage, also when the card is carried on with them, and until somebody has answered', () => {
    const work = day([0, puts('plan')], [60, waits('PM')], [50, puts('code')], [70, waits('QA')], [40, waits('PM', true)], [35, puts('review')]);
    expect([spent(work), spent(work, 60)]).toStrictEqual(['plan 110 PM 50, code 145 PM 110 QA 75, review 0', 'plan 110 PM 50, code 145 PM 110 QA 75, review 60 QA 60']);
    // Given to somebody else with the column, and back to the person.
    expect(spent(goes(work, [60, puts('review', 'PM')], [90, puts('review', null)], [60, puts('review', 'PM')]), 40)).toBe('plan 110 PM 50, code 145 PM 110 QA 75, review 250 QA 60 PM 130');
  });

  it('is one sum for all those who do not take part: anything can be written there', () => {
    const work = day([0, puts('plan')], [10, waits('release 2')], [60, waits('release 2', true)], [5, waits('the night')], [45, waits('the night', true)]);
    expect([spent(work), standing(work.desk, 1).trail?.waited]).toStrictEqual(['plan 120 (others) 105', [{ who: '', ms: 105_000 }]]);
  });

  it('counts for nothing when it was only a moment, or at a stage that the card has only passed', () => {
    expect(spent(day([0, puts('plan')], [60, waits('PM')], [20, waits('PM', true)]))).toBe('plan 80');
    expect(spent(day([0, puts('plan')], [60, waits('PM')], [100, puts('code')], [20, puts('review')]), 40)).toBe('plan 160 PM 100, review 40 PM 40');
    // And it goes on where the card is back soon.
    expect(spent(day([0, puts('plan')], [60, waits('PM')], [100, puts('code')], [20, puts('plan')]), 40)).toBe('plan 220 PM 140');
  });

  it('goes with their name, when that is another one now', () => {
    const work = day([0, puts('plan')], [0, waits('PM')], [60, puts('code')], [60, puts('review')], [60, waits('PM', true)], [60, puts('pr')]);
    const called = goes(work, [0, { kind: 'change-workflow', workflow: 'shop', change: { what: 'rename-person', who: 'PM', name: 'Anna' } }]);
    expect([spent(called), spent(goes(called, [0, UNDO]))]).toStrictEqual(['plan 60 Anna 60, code 60 Anna 60, review 120 Anna 60, pr 0', 'plan 60 PM 60, code 60 PM 60, review 120 PM 60, pr 0']);
    // Nobody has waited for the other one.
    const other = goes(work, [0, { kind: 'change-workflow', workflow: 'shop', change: { what: 'rename-person', who: 'QA', name: 'Ben' } }]).desk;
    expect(standing(other, 1)).toBe(standing(work.desk, 1));
  });
});
