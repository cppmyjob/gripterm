import { type Author, type Deed, type Desk, type Terminal, laneOf, obey, withLanes } from '@gripterm/core';
import { expect, it } from 'vitest';
import { changes } from '../desk/log-lines';

const PERSON: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const AGENT: Author = { kind: 'agent', terminal: at(1) };
const fileOf = (...stages: readonly string[]): string => JSON.stringify({ name: 'secret work', people: ['PM'], stages: stages.map((name) => ({ name })) });
const LANES = [laneOf('blog', fileOf('Draft'), undefined), laneOf('shop', fileOf('Plan', 'Code', 'Review'), undefined)];
const terminal = (number: number, stage: string | null): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 0, conversation: { id: `c${number}` }, stands: { at: stage === null ? null : { workflow: 'shop', stage } } });

it('who has come to which stage, and who has moved it, goes into the log: a terminal with its number and name, and the rest in numbers', () => {
  let desk: Desk = withLanes({ machine: { id: 'home', name: 'Home' }, nextNumber: 3, terminals: [terminal(1, 'plan'), terminal(2, null)] }, LANES);
  const lines = changes(desk);
  const does = (deed: Deed, by: Author = PERSON): readonly string[] => {
    const outcome = obey(desk, { by, deed }, { now: 1, agents: ['first'] });
    if (outcome.kind === 'refused') throw new Error(outcome.why);
    ({ desk } = outcome);
    return lines(desk);
  };
  const puts = (number: number, stage: string | null, workflow = 'shop'): Deed => ({ kind: 'place', terminal: at(number), at: stage === null ? null : { workflow, stage } });
  // The very first move is one too. As they stood the last time nobody has put them now.
  expect(does(puts(1, 'code'))).toStrictEqual(['terminal 1: idle', 'terminal 2: idle', 'terminal 1 "task 1": workflow 2, stage 2, by the person']);
  expect([
    does(puts(2, 'draft', 'blog')), does(puts(2, null)), does({ kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false }),
    does({ kind: 'at-stage', terminal: at(1), stage: 'Review' }, AGENT), does({ kind: 'put-back', terminal: at(1) }),
  ]).toStrictEqual([
    ['terminal 2 "task 2": workflow 1, stage 1, by the person'], ['terminal 2 "task 2": in no workflow, by the person'], [],
    ['terminal 1 "task 1": workflow 2, stage 3, by its agent'], ['terminal 1 "task 1": workflow 2, stage 2, by the person'],
  ]);
  // One that works for it, its card that goes after that, and what is left of it in the end.
  expect(does({ kind: 'open', name: 'the review', agent: 'first', folder: '/work', words: 'go', at: { workflow: 'shop', stage: 'review' } }, AGENT)).toStrictEqual([
    'terminal 3: starting', 'terminal 1 "task 1": workflow 2, stage 3, after its agents', 'terminal 3 "the review": workflow 2, stage 3, for terminal 1',
  ]);
  const closed = does({ kind: 'close', terminal: at(1) });
  expect([closed[0], does(puts(1, 'plan')).filter((line) => line.startsWith('terminal 1'))]).toStrictEqual(['terminal 1: closed', ['terminal 1 "task 1": workflow 2, stage 1, by the person']]);
  // Nobody moves one that is closed at the last stage and comes back, and whoever takes the place of a closed one is not put there by the person.
  does(puts(2, 'review'));
  expect([does({ kind: 'let-go', terminal: at(2) }), does({ kind: 'bring-back', terminal: at(2) })].map((all) => all.filter((line) => line.includes('stage')))).toStrictEqual([[], []]);
  const below: Terminal = { ...terminal(5, null), group: 4, stands: undefined as never };
  desk = { ...desk, terminals: [...desk.terminals, { ...terminal(4, 'code'), group: 4 }, below] };
  lines(desk);
  const drop: Deed = { kind: 'change-workflow', workflow: 'shop', change: { what: 'drop-stage', stage: 'code', to: 'plan' } };
  expect([does({ kind: 'let-go', terminal: at(4) }), does(drop), does({ kind: 'undo' }), does({ kind: 'bring-back', terminal: at(4) })].map((all) => all.filter((line) => line.startsWith('terminal 5')))).toStrictEqual([['terminal 5 "task 5": workflow 2, stage 2, in the place of a closed one'], ['terminal 5 "task 5": workflow 2, stage 1, by the person'], ['terminal 5 "task 5": workflow 2, stage 2, by the person'], []]);
  expect([...closed, ...lines(withLanes(desk, []))].filter((line) => /secret|Plan|Code|Review|Draft|PM|shop|blog/u.test(line))).toStrictEqual([]);
});
