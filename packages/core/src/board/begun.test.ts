import { expect, it } from 'vitest';
import type { Desk } from '../desk/desk';
import { learn } from '../desk/learn';
import type { Terminal } from '../terminal/terminal';
import { newlyBegun } from './begun';

const HOME = { machine: 'home', number: 1 };
const AT = { workflow: 'shop', stage: 'review' };
const BIG = { id: 'big', full: 'maker-big-5', title: 'Big' };
const deskOf = (over: Partial<Terminal>): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [{ address: HOME, name: 'shop', agent: 'second', folder: '/work', state: { kind: 'idle' }, since: 1, conversation: null, isSilent: true, stands: { at: AT }, ...over }] });
const begun = (over: Partial<Terminal>): unknown => { const before = deskOf(over); return newlyBegun(before, learn(before, HOME, { kind: 'state', state: { kind: 'working' } }, 5)); };

it('the first word to a new agent at a stage tells with whom the person works there, and with which model when they have chosen one', () => {
  expect([begun({}), begun({ works: { model: BIG, effort: 'high', at: 2 } }), begun({ works: { model: null, effort: 'low', at: 2 } })]).toStrictEqual([[{ ...AT, agent: 'second' }], [{ ...AT, agent: 'second', model: 'big', effort: 'high' }], [{ ...AT, agent: 'second', effort: 'low' }]]);
});

it('nothing is told by what stands nowhere, by one that somebody has spoken to before, and by one that another agent has opened', () => {
  expect([begun({ stands: { at: null } }), begun({ isSilent: false }), begun({ origin: { by: 'agent', number: 2, name: 'main' } })]).toStrictEqual([[], [], []]);
  const silent = deskOf({});
  expect(newlyBegun(silent, learn(silent, HOME, { kind: 'name', name: 'the prices', saidAt: 3 }, 5))).toStrictEqual([]);
});
