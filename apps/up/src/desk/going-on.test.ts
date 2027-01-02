import type { Agent, Deed, Desk, Terminal } from '@gripterm/core';
import { NO_BOARD, boardOf, laneOf } from '@gripterm/core';
import { expect, it } from 'vitest';
import { DeskKeeper } from './desk-keeper';
import { isLost } from './lost';

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const agent = (over: Partial<Agent> = {}): Agent => ({ kind: 'first', title: 'First', command: 'first', launch: async () => await Promise.resolve({ refused: 'not used here' }), line: () => '', said: () => null, sends: ['\r'], ...over });
const closed = (number: number, id: string | null, kind = 'first'): NonNullable<Desk['board']>['closed'][number] => ({ address: at(number), name: `task ${number}`, agent: kind, folder: '/shop', conversation: id === null ? null : { id }, stands: { at: { workflow: 'shop', stage: 'plan' } }, closedAt: 1 });
const DESK: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 9, terminals: [], board: { ...NO_BOARD, lanes: [laneOf('shop', '{"stages":["Plan","PR"]}', undefined)], closed: [closed(1, 'there'), closed(2, 'gone'), closed(3, null), closed(4, 'gone', 'second')] } };
const goOn = (number: number, fresh = false): Deed => ({ kind: 'go-on', terminal: at(number), fresh });

it('a conversation is lost when its agent says that it does not have it. One that cannot say goes on by itself, and nobody asks about anything else', () => {
  const asked: unknown[] = [];
  const agents = [agent({ hasConversation: (id, env) => { asked.push([id, env.HOME]); return id !== 'gone'; } }), agent({ kind: 'second' })];
  const lost = (deed: Deed): boolean => isLost(DESK, deed, { agents, env: { HOME: '/me' } });
  expect([1, 2, 3, 4, 7].map((number) => lost(goOn(number)))).toStrictEqual([false, true, false, false, false]);
  expect([lost({ kind: 'close', terminal: at(2) }), asked]).toStrictEqual([false, [['there', '/me'], ['gone', '/me']]]);
});

it('so it is with the conversation of a piece of work that was done', () => {
  const { closed: cards, ...board } = boardOf(DESK);
  const desk: Desk = { ...DESK, board: { ...board, closed: [], done: cards.map((card) => ({ card, at: 5, stages: [] })) } };
  const lost = (number: number): boolean => isLost(desk, { kind: 'open-again', terminal: at(number) }, { agents: [agent({ hasConversation: (id) => id !== 'gone' })], env: {} });
  expect([1, 2, 3, 7].map(lost)).toStrictEqual([false, true, false, false]);
});

it('before a closed terminal goes on it is looked at whether its program can run in its folder, and then it starts', async () => {
  const [looked, started]: [unknown[], (string | undefined)[]] = [[], []];
  let cannot: string | null = 'There is no folder "/shop".';
  const nothing = (): void => undefined;
  const keeper = new DeskKeeper(DESK, {
    agents: [agent()], keepWorkflows: () => null, conversations: { keep: nothing, notesOf: () => () => null }, save: nothing, changed: nothing,
    isLost: (desk, deed) => deed.kind === 'go-on' && boardOf(desk).closed.find(({ address }) => address.number === deed.terminal.number)?.conversation?.id === 'gone',
    cannotStart: async ({ kind }, wanted) => { looked.push([kind, wanted]); return await Promise.resolve(cannot); },
    prepare: async (_agent: Agent, { conversation }: Terminal) => { started.push(conversation?.id); return await Promise.resolve({ refused: 'not used here' }); },
    place: () => { throw new Error('No program comes up here.'); },
  });
  expect([await keeper.command({ kind: 'person', at: 'here' }, goOn(1)), looked, keeper.desk]).toStrictEqual([{ refused: cannot, opened: null }, [['first', { folder: '/shop', words: '' }]], DESK]);
  cannot = null;
  // Nothing starts, so nobody looks.
  const { refused, opened } = await keeper.command({ kind: 'person', at: 'here' }, goOn(2));
  expect([refused, opened, looked.length, boardOf(keeper.desk).closed.find(({ address }) => address.number === 2)?.isLost]).toStrictEqual([expect.stringContaining('is not there any more'), null, 1, true]);
  expect([(await keeper.command({ kind: 'person', at: 'here' }, goOn(1))).opened, started]).toStrictEqual([at(9), ['there']]);
});
