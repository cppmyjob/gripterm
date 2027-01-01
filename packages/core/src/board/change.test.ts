import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { type Outcome, obey } from '../desk/obey';
import type { Terminal } from '../terminal/terminal';
import { type Lane, laneOf } from './board';
import { boardOf, inOrder, withLanes } from './cards';
import type { WorkflowChange } from './edit';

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

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const TEAM = laneOf('team', '{"name":"Team","people":["PM","QA"],"stages":["Plan","Code","PR"]}', undefined);
const BLOG = laneOf('blog', '{"stages":["Draft","Publish"]}', undefined);
const terminal = (number: number, where: string, ...who: readonly string[]): Terminal => {
  const [workflow = '', stage = ''] = where.split('/');
  return { address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: null, stands: { at: where === '' ? null : { workflow, stage }, ...(where === '' ? {} : { trail: { since: 100 } }), ...(who.length === 0 ? {} : { awaits: who.map((one) => ({ who: one, since: 300 })), passedAt: 300 }) } };
};
const withTerminals = (...terminals: readonly Terminal[]): Desk => ({ ...deskOf(BLOG, TEAM), nextNumber: 10, terminals });
const place = (number: number, workflow: string, stage: string): Deed => ({ kind: 'place', terminal: at(number), at: { workflow, stage } });
const changes = (change: WorkflowChange, workflow = 'team'): Deed => ({ kind: 'change-workflow', workflow, change });
const OFF: Deed = { kind: 'take-workflow-off', workflow: 'team' };
const add = (text: string): Deed => ({ kind: 'add-workflow', text });
/** Every card by its number, a * when its terminal is closed, where it stands, and whom it waits for. */
const cards = (desk: Desk): string => inOrder(desk).map((number) => {
  const closed = boardOf(desk).closed.find(({ address }) => address.number === number);
  const stands = (closed ?? desk.terminals.find(({ address }) => address.number === number))?.stands;
  return [`${number}${closed === undefined ? '' : '*'}`, stands?.at === null ? '-' : `${stands?.at.workflow}/${stands?.at.stage}`, ...(stands?.awaits ?? []).map(({ who }) => who)].join(' ');
}).join(', ');
const lanes = (desk: Desk): readonly string[] => boardOf(desk).lanes.map(({ id, workflow }) => `${id}: ${workflow === null ? 'cannot be read' : workflow.stages.map(({ name }) => name).join(' ')}`);
const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);

describe('a stage that goes', () => {
  const desk = withTerminals(terminal(1, 'team/code', 'PM'), terminal(2, 'team/plan'), terminal(3, 'blog/draft'), terminal(4, 'team/code'));
  const closed = does(desk, { kind: 'close', terminal: at(4) });

  it('takes the cards that stand there to where the person says, closed ones too, and they wait for the same ones. All of it is one step', () => {
    const after = does(closed, changes({ what: 'drop-stage', stage: 'code', to: 'plan' }));
    expect([lanes(after), cards(after)]).toStrictEqual([['blog: Draft Publish', 'team: Plan PR'], '1 team/plan PM, 2 team/plan, 3 blog/draft, 4* team/plan']);
    const back = does(after, UNDO);
    expect([lanes(back), cards(back), boardOf(after).steps.length - boardOf(back).steps.length]).toStrictEqual([lanes(closed), cards(closed), 1]);
  });

  it('does not go as long as nobody has said where they go', () => {
    expect([null, 'code'].map((to) => why(command(closed, changes({ what: 'drop-stage', stage: 'code', to }))))).toStrictEqual(Array.from({ length: 2 }, () => 'Terminals stand at this stage. Say first where they go.'));
    expect(lanes(does(closed, changes({ what: 'drop-stage', stage: 'pr', to: null })))).toStrictEqual(['blog: Draft Publish', 'team: Plan Code']);
  });

  it('a card that was moved since stays where it is when the stage is back', () => {
    const after = does(closed, changes({ what: 'drop-stage', stage: 'code', to: 'plan' }));
    const moved: Desk = { ...after, terminals: after.terminals.map((one) => (one.address.number === 1 ? { ...one, stands: { at: { workflow: 'team', stage: 'pr' } } } : one)) };
    expect([cards(moved), cards(does(moved, UNDO))]).toStrictEqual(['1 team/pr, 2 team/plan, 3 blog/draft, 4* team/plan', '1 team/pr, 2 team/plan, 3 blog/draft, 4* team/code']);
  });
});

it('whoever is called another way is waited for under the new name, by those of this workflow', () => {
  const desk = withTerminals(terminal(1, 'team/code', 'QA', 'pm'), terminal(2, 'blog/draft', 'PM'));
  const after = does(desk, changes({ what: 'rename-person', who: 'PM', name: ' An\u200Bn' }));
  expect([cards(after), cards(does(after, UNDO)), cards(does(after, changes({ what: 'drop-person', who: 'Ann' })))]).toStrictEqual(['1 team/code QA Ann, 2 blog/draft PM', cards(desk), '1 team/code QA Ann, 2 blog/draft PM']);
});

it('the very name that somebody has already is no change, also when it is written on a card in another way', () => {
  const desk = withTerminals(terminal(1, 'team/code', 'pm'));
  expect(cards(does(desk, changes({ what: 'rename-person', who: 'PM', name: 'PM' })))).toBe('1 team/code pm');
});

it('what cannot be is said, and nothing is changed', () => {
  expect(why(command(deskOf(TEAM), changes({ what: 'stage', stage: 'plan', now: { name: 'code' } })))).toBe('Two stages are called "Code".');
  // What says nothing new is no step.
  expect(boardOf(does(deskOf(TEAM), changes({ what: 'stage', stage: 'plan', now: { name: 'Plan' } }))).steps).toStrictEqual([]);
});

describe('one more workflow', () => {
  it.each<[string, string, string]>([
    ['Bug fix', 'bug-fix', 'its name'],
    ['  \u0420\u0435\u043B\u0438\u0437 v2 (web)! ', '\u0440\u0435\u043B\u0438\u0437-v2-web', 'letters of any language'],
    ['TEAM', 'team-2', 'a name that is taken'],
    ['blog 2', 'blog-2', 'one that only looks like a second one'],
    ['Con', 'workflow-con', 'a name that means a device to some systems'],
    ['\u2192 / \u2190', 'workflow', 'no letter at all'],
  ])('called %s has the file %s: %s', (name, id) => {
    expect(boardOf(does(deskOf(BLOG, TEAM), add(JSON.stringify({ name, stages: ['A'] })))).lanes.map((lane) => lane.id)).toContain(id);
  });

  it('stands among the others by the name of its file, and is gone again when that is taken back. Its cards are in no workflow then', () => {
    const after = does(withTerminals(terminal(1, 'team/code'), terminal(2, '')), add('{"name":"Shop","stages":["Plan","Sell"]}'));
    expect([lanes(after), lanes(does(after, UNDO))]).toStrictEqual([['blog: Draft Publish', 'shop: Plan Sell', 'team: Plan Code PR'], ['blog: Draft Publish', 'team: Plan Code PR']]);
    const begun: Desk = { ...after, terminals: [...after.terminals, terminal(3, 'shop/sell', 'Ann')] };
    expect(cards(does(begun, UNDO))).toBe('1 team/code, 2 -, 3 - Ann');
    // Two that say the same have two files.
    expect(lanes(does(after, add('{"name":"Shop","stages":["Plan"]}')))).toContain('shop-2: Plan');
  });

  it('without a name has one all the same, and what is no workflow is none', () => {
    expect(boardOf(does(deskOf(), add('{"stages":["A"]}'))).lanes.map(({ id, workflow }) => [id, workflow?.name])).toStrictEqual([['my-workflow', 'My workflow']]);
    expect([add('{"stages":[]}'), add('1. Plan')].map((deed) => why(command(deskOf(), deed)))).toStrictEqual(['There is no stage in "stages".', expect.any(String)]);
  });

  it('is not written over when somebody has changed its file since', () => {
    const after = does(deskOf(BLOG), add('{"name":"Shop","stages":["Plan"]}'));
    const since = withLanes(after, boardOf(after).lanes.map((lane) => (lane.id === 'shop' ? laneOf('shop', '{"name":"Shop","stages":["Plan","Code"]}', lane) : lane)));
    const outcome = done(since, UNDO);
    expect([outcome.but, lanes(outcome.desk)]).toStrictEqual(['The file of "Shop" was changed since, so that stays as it is.', ['blog: Draft Publish', 'shop: Plan Code']]);
  });
});

it('a stage is taken away without a question when only those stand there who stand below another one: no card is left there', () => {
  const below = { ...terminal(2, 'team/plan'), group: 1, stands: { at: { workflow: 'team', stage: 'plan' }, leads: true } };
  const drop: Deed = { kind: 'change-workflow', workflow: 'team', change: { what: 'drop-stage', stage: 'plan', to: null } };
  expect(lanes(done(withTerminals({ ...terminal(1, 'team/code'), group: 1 }, below), drop).desk)).toContain('team: Code PR');
  expect(command(withTerminals(terminal(1, 'team/code'), terminal(2, 'team/plan')), drop)).toStrictEqual({ kind: 'refused', why: 'Terminals stand at this stage. Say first where they go.' });
});

describe('a workflow that is taken off the board', () => {
  const desk = does(withTerminals(terminal(1, 'team/code', 'PM'), terminal(2, 'team/plan'), terminal(3, 'blog/draft'), terminal(4, 'team/code')), { kind: 'move', terminal: at(3), before: at(1) }, { kind: 'place', terminal: at(4), at: { workflow: 'team', stage: 'code' }, before: at(1) }, { kind: 'close', terminal: at(4) });

  it('leaves its terminals in no workflow, as if they had been carried there, and the cards of closed ones go with it', () => {
    const { desk: after, effects } = done(desk, OFF);
    expect([lanes(after), cards(after), effects, after.terminals.length]).toStrictEqual([['blog: Draft Publish'], '1 - PM, 2 -, 3 blog/draft', [], 3]);
  });

  it('is back with everything when that is taken back, each card in its place', () => {
    const back = does(desk, OFF, UNDO);
    expect([cards(desk), cards(back), lanes(back), boardOf(back).closed]).toStrictEqual(['4* team/code, 1 team/code PM, 2 team/plan, 3 blog/draft', cards(desk), lanes(desk), boardOf(desk).closed]);
  });

  it('also when the others have changed their places meanwhile, and that is taken back first', () => {
    const five = does({ ...desk, terminals: [...desk.terminals, terminal(5, 'team/plan')] }, { kind: 'place', terminal: at(5), at: { workflow: 'team', stage: 'plan' }, before: at(2) }, { kind: 'close', terminal: at(5) });
    const after = does(five, OFF, place(2, 'blog', 'draft'), { ...place(1, 'blog', 'draft'), before: null } as Deed);
    expect([cards(five), cards(after), cards(does(after, UNDO, UNDO, UNDO))]).toStrictEqual(['4* team/code, 1 team/code PM, 5* team/plan, 2 team/plan, 3 blog/draft', '2 blog/draft, 3 blog/draft, 1 blog/draft PM', cards(five)]);
  });

  it('is back without the cards that have moved since, and one whose terminal is back has one card', () => {
    const leaves = does(desk, { kind: 'let-go', terminal: at(2) }, OFF);
    const since = does(leaves, { kind: 'bring-back', terminal: at(2) });
    expect(cards(since)).toBe('1 - PM, 2 -, 3 blog/draft');
    const moved: Desk = { ...since, terminals: since.terminals.map((one) => (one.address.number === 1 ? { ...one, stands: { at: { workflow: 'blog', stage: 'draft' } } } : one)) };
    expect(cards(does(moved, UNDO))).toBe('4* team/code, 1 blog/draft, 2 team/plan, 3 blog/draft');
  });

  it('goes also when nobody can read its file, and comes back as it was', () => {
    const broken = laneOf('odd', '{', undefined);
    const after = does(deskOf(broken, TEAM), { kind: 'take-workflow-off', workflow: 'odd' });
    expect([lanes(after), boardOf(does(after, UNDO)).lanes]).toStrictEqual([['team: Plan Code PR'], [broken, TEAM]]);
  });

  it('is not brought back over a file that has its name now', () => {
    const outcome = done(withLanes(does(desk, OFF), [BLOG, laneOf('team', '{"name":"Another","stages":["A"]}', undefined)]), UNDO);
    expect([outcome.but, lanes(outcome.desk)]).toStrictEqual(['The file of "Team" is there again, so that stays as it is.', ['blog: Draft Publish', 'team: A']]);
  });
});

it('only a person at this computer brings a workflow or takes one off, and only one that is there', () => {
  const away: Author = { kind: 'person', at: 'away' };
  expect([command(deskOf(TEAM), add('{"stages":["A"]}'), away), command(deskOf(TEAM), OFF, away), command(deskOf(BLOG), OFF)].map(why)).toStrictEqual(['Only a person at this computer can change a workflow.', 'Only a person at this computer can change a workflow.', 'This workflow is not here any more.']);
});
