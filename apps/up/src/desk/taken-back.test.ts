import { type Author, type Deed, boardOf, laneOf } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ONE, PERSON, TWO, wholeDesk } from '../testing/whole-desk';
import type { DeskKeeper } from './desk-keeper';

const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };
const FIRST: Author = { kind: 'agent', terminal: ONE };
const SHOP = laneOf('shop', '{"stages":["Plan","Code","PR"]}', undefined);
const UNDO: Deed = { kind: 'undo' };
const puts = (stage: string): Deed => ({ kind: 'place', terminal: ONE, at: { workflow: 'shop', stage } });
const stageOf = (keeper: DeskKeeper): string | undefined => keeper.desk.terminals[0]?.stands?.at?.stage;

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

it('a terminal that has closed by itself is no step of the person: the one before it is taken back', async () => {
  const { keeper, agent } = await wholeDesk();
  keeper.lay([SHOP]);
  for (const stage of ['plan', 'code']) await keeper.command(PERSON, puts(stage));
  await keeper.command(FIRST, { kind: 'open', name: 'the test', agent: 'first', folder: '/', words: 'run the tests', closes: true });
  await seconds(0);
  agent(2).is('idle', 'working', 'idle');
  agent(2).shows({ kind: 'answer', paragraphs: ['All is well.'], isWhole: true });
  await seconds(6);
  expect(keeper.desk.leaving?.map(({ terminal }) => terminal.address)).toStrictEqual([TWO]);
  expect([await keeper.command(PERSON, UNDO), stageOf(keeper), keeper.desk.terminals.length]).toStrictEqual([{ refused: null, opened: null }, 'plan', 1]);
  // Also when its time is over nobody has done that but the program.
  await seconds(10);
  expect(boardOf(keeper.desk).steps.map(({ kind }) => kind)).toStrictEqual(['card']);
});

it('what cannot be had back is said, although something has changed by that: the next press takes the step before', async () => {
  const { keeper, agent, saved } = await wholeDesk();
  keeper.lay([SHOP]);
  agent(1).is('working', 'idle');
  await keeper.command(PERSON, puts('plan'));
  await keeper.command(PERSON, puts('code'));
  await keeper.command(PERSON, { kind: 'close', terminal: ONE });
  const closed = (): string | undefined => boardOf(keeper.desk).closed[0]?.stands.at?.stage;
  expect([(await keeper.command(PERSON, UNDO)).refused, closed()]).toStrictEqual(['"terminal" is closed for good. Press its card to go on with the same conversation.', 'code']);
  expect([await keeper.command(PERSON, UNDO), closed(), saved.at(-1) === keeper.desk]).toStrictEqual([{ refused: null, opened: null }, 'plan', true]);
  // Nobody hears of files any more when everything is over.
  keeper.close();
  keeper.lay([]);
  expect(boardOf(keeper.desk).lanes).toStrictEqual([SHOP]);
});
