import { laneOf, newlyBegun } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ONE, PERSON, wholeDesk } from '../testing/whole-desk';

const SHOP = laneOf('shop', '{"stages":[{"name":"Plan","say":"/plan"},{"name":"Review","say":"/review"}]}', undefined);
beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

it('the card is at the stage of a command before anybody hears that the agent works on it: so that is where the person has begun with it', async () => {
  const { keeper, agent, saved } = await wholeDesk();
  keeper.lay([SHOP]);
  await keeper.command(PERSON, { kind: 'place', terminal: ONE, at: { workflow: 'shop', stage: 'plan' } });
  agent(1).has('/review');
  agent(1).is('working');
  expect(keeper.desk.terminals[0]?.stands?.at).toStrictEqual({ workflow: 'shop', stage: 'review' });
  const all = saved.slice(-4);
  expect(all.slice(1).flatMap((desk, place) => newlyBegun(all[place] ?? desk, desk))).toStrictEqual([{ workflow: 'shop', stage: 'review', agent: 'first' }]);
  keeper.close();
  agent(1).has('/plan');
  expect(keeper.desk.terminals[0]?.stands?.at?.stage).toBe('review');
});
