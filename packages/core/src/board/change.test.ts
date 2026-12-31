import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { type Outcome, obey } from '../desk/obey';
import { type Lane, laneOf } from './board';
import { boardOf, withLanes } from './cards';

const HERE: Author = { kind: 'person', at: 'here' };
const SHOP = laneOf('shop', '{"stages":["Plan"],"people":["PM","QA"],"widths":{"PM":150},"team":7}', undefined);
const deskOf = (...lanes: readonly Lane[]): Desk => withLanes({ machine: { id: 'home', name: 'Home' }, nextNumber: 1, terminals: [] }, lanes);
const command = (desk: Desk, deed: Deed, by: Author = HERE): Outcome => obey(desk, { by, deed }, { now: 5000, agents: [] });
function done(desk: Desk, deed: Deed): Extract<Outcome, { kind: 'done' }> {
  const outcome = command(desk, deed);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome;
}
const does = (desk: Desk, ...deeds: readonly Deed[]): Desk => deeds.reduce((now, deed) => done(now, deed).desk, desk);
const pulls = (widths: Readonly<Record<string, number | null>>, workflow = 'shop'): Deed => ({ kind: 'change-workflow', workflow, change: { what: 'widths', widths } });
const UNDO: Deed = { kind: 'undo' };
const widthsOf = (desk: Desk): unknown => boardOf(desk).lanes[0]?.workflow?.widths;

describe('the widths of the columns', () => {
  it('are those somebody has pulled them to, in whole pixels, and as usual again when they want that. Everything else stays', () => {
    const wide = does(deskOf(SHOP), pulls({ stages: 180.4, QA: -5 }));
    expect([widthsOf(wide), widthsOf(does(wide, pulls({ PM: null, QA: null }))), widthsOf(does(wide, pulls({ QA: 1e9 })))]).toStrictEqual([{ PM: 150, stages: 180, QA: 1 }, { stages: 180 }, { PM: 150, stages: 180, QA: 10_000 }]);
    expect(boardOf(wide).lanes[0]).toStrictEqual({ ...SHOP, workflow: { ...SHOP.workflow, widths: { PM: 150, stages: 180, QA: 1 } } });
  });

  it('are a step that can be taken back, unless nothing was changed', () => {
    const wide = does(deskOf(SHOP), pulls({ PM: 200 }), pulls({ PM: 200 }), pulls({ QA: 99 }));
    expect([boardOf(wide).steps.length, widthsOf(does(wide, UNDO)), widthsOf(does(wide, UNDO, UNDO)), done(does(wide, UNDO, UNDO), UNDO).but]).toStrictEqual([2, { PM: 200 }, { PM: 150 }, undefined]);
  });

  it.each<[string, readonly Lane[], string]>([
    ['the file was changed by somebody else since', [laneOf('shop', '{"stages":["Plan","Code"]}', SHOP)], 'The file of "shop" was changed since, so that stays as it is.'],
    ['nobody can read the file now', [laneOf('shop', '{', SHOP)], 'The file of "shop" cannot be read now, so that stays as it is.'],
    ['the file is gone', [], 'The file of "shop" cannot be read now, so that stays as it is.'],
  ])('are not taken back when %s, and the step is gone', (_when, lanes, why) => {
    const since = withLanes(does(deskOf(SHOP), pulls({ PM: 200 })), lanes);
    const outcome = done(since, UNDO);
    expect([outcome.but, boardOf(outcome.desk).lanes, boardOf(outcome.desk).steps]).toStrictEqual([why, lanes, []]);
  });
});

it('a workflow is changed only by a person at this computer, and only when its file can be read', () => {
  const [desk, broken] = [deskOf(SHOP), deskOf(laneOf('shop', '{', SHOP), laneOf('new', '{', undefined))];
  const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);
  expect([command(desk, pulls({}), { kind: 'person', at: 'away' }), command(desk, pulls({}, 'blog')), command(broken, pulls({})), command(broken, pulls({}, 'new'))].map(why)).toStrictEqual([
    'Only a person at this computer can change a workflow.', 'This workflow is not here any more.', 'Its file cannot be read now. Mend that first.', 'Its file cannot be read now. Mend that first.',
  ]);
});
