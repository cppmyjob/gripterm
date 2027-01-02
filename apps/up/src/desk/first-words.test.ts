import type { Agent, Desk, News, TerminalState } from '@gripterm/core';
import { expect, it } from 'vitest';
import type { Ready } from '../programs/prepare';
import { FORGETS, SILENT } from '../testing/silent';
import { DeskKeeper } from './desk-keeper';

const FIRST = { machine: 'home', number: 1 };
const nothing = (): void => undefined;
const AGENT: Agent = { kind: 'first-agent', title: 'First Agent', command: 'first', launch: async () => await Promise.resolve({ refused: 'not used here' }), ...SILENT };

/** A terminal that was opened with words, and what is left of them after each of these states. */
async function leftAfter(hasWords: boolean, ...states: readonly TerminalState['kind'][]): Promise<readonly unknown[]> {
  const ready: Ready = { program: { file: 'x', args: [], folder: '/', env: {} }, ask: async () => await Promise.resolve(null), reads: SILENT, hasWords, hasDoor: false, works: null, launch: { args: [], env: {}, conversation: null, follow: () => nothing } };
  const hears: ((news: News) => void)[] = [];
  const desk: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 1, terminals: [] };
  const keeper = new DeskKeeper(desk, {
    keepWorkflows: () => null, isLost: () => false,
    conversations: FORGETS,
    agents: [AGENT], prepare: async () => await Promise.resolve(ready), cannotStart: async () => await Promise.resolve(null), save: nothing, changed: nothing,
    place: (_size, { learn }) => {
      hears.push((news) => { learn(news, null); });
      return { called: () => undefined, isInUse: false, quietMs: Infinity, close: nothing, look: async () => await Promise.resolve({ rows: [], written: [], cursor: null }), paste: nothing, resize: nothing, run: nothing, seen: nothing, type: nothing, unwatch: nothing, watch: nothing };
    },
  });
  await keeper.command({ kind: 'person', at: 'here' }, { kind: 'open', name: '', agent: 'first-agent', folder: '/', words: 'go' });
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  return states.map((kind) => {
    hears[0]?.({ kind: 'state', state: kind === 'waiting' ? { kind, about: null } : { kind } } as News);
    return keeper.desk.terminals.find(({ address }) => address.number === FIRST.number)?.firstWords;
  });
}

it('an agent that was started with its first words has them when it is there. A question before that stands in their way, and as long as nobody can read what it does nobody knows', async () => {
  expect(await leftAfter(true, 'starting', 'waiting', 'unclear', 'idle')).toStrictEqual(['go', 'go', 'go', null]);
  for (const kind of ['background', 'working'] as const) expect(await leftAfter(true, kind)).toStrictEqual([null]);
});

it('one that was started without them has not got them by being there', async () => {
  expect(await leftAfter(false, 'idle', 'working')).toStrictEqual(['go', 'go']);
});
