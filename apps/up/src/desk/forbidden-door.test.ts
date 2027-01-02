import type { Agent, Author, Desk, News } from '@gripterm/core';
import { expect, it } from 'vitest';
import type { Ready } from '../programs/prepare';
import { FORGETS, SILENT } from '../testing/silent';
import { DeskKeeper } from './desk-keeper';

const HERE: Author = { kind: 'person', at: 'here' };
const nothing = (): void => undefined;
const BAN = 'An administrator allows no other servers.';
const agent = (kind: string): Agent => ({ kind, title: kind, command: 'x', launch: async () => await Promise.resolve({ refused: 'not used here' }), ...SILENT, door: { args: () => ['--door'], isForbidden: ({ rows }) => rows.includes(BAN) } });

interface Around {
  readonly keeper: DeskKeeper;
  /** Whether each start had the door with it, by the kind of the agent. */
  readonly starts: readonly string[];
  readonly open: (kind: string) => Promise<void>;
  /** What becomes known of the last one that was started. */
  readonly hears: (news: News) => Promise<void>;
  readonly states: () => readonly string[];
}

function around(shows: string): Around {
  const starts: string[] = [];
  const places: ((news: News) => void)[] = [];
  const desk: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 1, terminals: [] };
  const keeper = new DeskKeeper(desk, {
    keepWorkflows: () => null, isLost: () => false,
    conversations: FORGETS,
    agents: [agent('first-agent'), agent('second-agent')], cannotStart: async () => await Promise.resolve(null), save: nothing, changed: nothing,
    prepare: async ({ kind }, _terminal, hasDoor): Promise<Ready> => {
      starts.push(`${kind} ${hasDoor}`);
      return await Promise.resolve({ program: { file: 'x', args: [], folder: '/', env: {} }, ask: async () => await Promise.resolve(null), reads: SILENT, hasWords: false, hasDoor, works: null, launch: { args: [], env: {}, conversation: null, follow: () => nothing } });
    },
    place: (_size, { learn }) => {
      places.push((news) => { learn(news, null); });
      return { called: () => undefined, isInUse: false, quietMs: Infinity, close: nothing, look: async () => await Promise.resolve({ rows: [shows], written: [], cursor: null }), paste: nothing, resize: nothing, run: nothing, seen: nothing, type: nothing, unwatch: nothing, watch: nothing };
    },
  });
  const settled = async (): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, 0); }); };
  return {
    keeper, starts,
    open: async (kind) => { await keeper.command(HERE, { kind: 'open', name: '', agent: kind, folder: '/' }); await settled(); },
    hears: async (news) => { places.at(-1)?.(news); await settled(); },
    states: () => keeper.desk.terminals.map(({ state }) => state.kind),
  };
}
const ENDED: News = { kind: 'ended', code: 1, why: null };

it('a program that ends because nobody may tell it of the door is started again without that, and so is every other one of its kind', async () => {
  const { starts, open, hears, states } = around(BAN);
  await open('first-agent');
  await hears(ENDED);
  expect([starts, states()]).toStrictEqual([['first-agent true', 'first-agent false'], ['starting']]);
  await open('first-agent');
  await open('second-agent');
  expect(starts.slice(2)).toStrictEqual(['first-agent false', 'second-agent true']);
  // Without the door it has ended for a reason of its own.
  const other = around(BAN);
  await other.open('first-agent');
  await other.hears(ENDED);
  await other.hears(ENDED);
  expect([other.starts.length, other.states()]).toStrictEqual([2, ['stopped']]);
});

it('one that has taken so long to say so that it seemed to ask something is started again too. One that ends for any other reason has ended', async () => {
  const { starts, open, hears } = around(BAN);
  await open('first-agent');
  await hears({ kind: 'state', state: { kind: 'waiting', about: 'asks something before it starts' } });
  await hears(ENDED);
  expect(starts).toStrictEqual(['first-agent true', 'first-agent false']);
  const [usual, later] = [around('Goodbye.'), around(BAN)];
  await usual.open('first-agent');
  await usual.hears(ENDED);
  await later.open('first-agent');
  await later.hears({ kind: 'state', state: { kind: 'idle' } });
  await later.hears(ENDED);
  expect([usual.starts.length, usual.states(), later.starts.length, later.states()]).toStrictEqual([1, ['stopped'], 1, ['stopped']]);
});
