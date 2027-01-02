import { type Said, type ToSend, comesFirst } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTER, ESC, answer, choice } from '../testing/watched-agent';
import { ONE, PERSON, wholeDesk } from '../testing/whole-desk';

type World = Awaited<ReturnType<typeof wholeDesk>>;
const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };
/** The person presses Send on the card of the agent. Tells why not. */
async function send({ keeper }: World, text = '/code', waits: ToSend['of'] | undefined = 'stage'): Promise<string | null> {
  const answered = keeper.command(PERSON, { kind: 'put', terminal: ONE, text, send: true, waits });
  await seconds(1);
  return (await answered).refused;
}
/** What was sent there so far, what waits, and what has to come before that. */
function there({ keeper, agent }: World): readonly unknown[] {
  const [terminal] = keeper.desk.terminals;
  return [agent(1).sent, terminal?.toSend?.text ?? null, terminal === undefined ? null : comesFirst(terminal)];
}
/** The agent works, and words are sent to it meanwhile. */
async function atWork(): Promise<World> {
  const world = await wholeDesk();
  world.agent(1).is('working');
  await seconds(1);
  await send(world);
  return world;
}
async function ends(world: World, said: Said | null): Promise<void> {
  world.agent(1).shows(said);
  world.agent(1).is('idle');
  await seconds(30);
}

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

describe('words for an agent that is at work', () => {
  it('wait, and go once as those of the person when its turn is over', async () => {
    const world = await atWork();
    await seconds(60);
    expect(there(world)).toStrictEqual([[], '/code', 'its-turn']);
    await ends(world, answer('It is done.'));
    expect(there(world)).toStrictEqual([['/code'], null, null]);
    // So the turn they begin is one of the person, and its end calls them.
    world.agent(1).is('working');
    await ends(world, answer('Here it is.'));
    expect([world.list(1), there(world)[0]]).toStrictEqual(['unseen: Here it is.', ['/code']]);
  });

  it.each<[string, Said | null, string]>([
    ['it has asked something in words', answer('Shall I move it?'), 'asked'], ['it asks with answers to choose from', choice('Move it?'), 'asked'],
    ['its service has refused', { kind: 'refused', words: 'API Error: 529 Overloaded', below: 'go on' }, 'refused'],
    ['somebody has scrolled up', { kind: 'scrolled' }, 'out-of-sight'], ['something of its own program lies over its last words', null, 'out-of-sight'],
  ])('do not go by themselves when %s, and go when the person says so', async (_when, said, first) => {
    const world = await atWork();
    await ends(world, said);
    expect(there(world)).toStrictEqual([[], '/code', first]);
    await world.keeper.command(PERSON, { kind: 'send-words-now', terminal: ONE });
    expect(there(world)).toStrictEqual([['/code'], null, null]);
  });

  it('do not go when the person has stopped it. What they say to it then begins a turn, and after that they go', async () => {
    const world = await atWork();
    world.agent(1).typed(ESC);
    await ends(world, { kind: 'nothing' });
    expect(there(world)).toStrictEqual([[], '/code', 'stopped']);
    world.agent(1).typed(ENTER);
    world.agent(1).is('working');
    await ends(world, answer('It is done.'));
    expect(there(world)).toStrictEqual([['', '/code'], null, null]);
  });

  it('wait for the last words to come back into sight', async () => {
    const world = await atWork();
    await ends(world, null);
    world.agent(1).shows(answer('It is done.'));
    await seconds(2);
    expect(there(world)).toStrictEqual([['/code'], null, null]);
  });

  it('do not go while the person is busy in that terminal, and never when they have taken them back', async () => {
    const [busy, back] = [await atWork(), await atWork()];
    busy.agent(1).uses(true);
    await back.keeper.command(PERSON, { kind: 'take-words-back', terminal: ONE });
    for (const world of [busy, back]) await ends(world, answer('It is done.'));
    expect([there(busy), there(back)]).toStrictEqual([[[], '/code', null], [[], null, null]]);
    busy.agent(1).uses(false);
    await seconds(1);
    expect(there(busy)).toStrictEqual([['/code'], null, null]);
  });
});

it('words that an agent at rest can hear go at once. What its line does not take the person hears, and nothing waits then', async () => {
  const world = await wholeDesk();
  expect([await send(world), there(world)]).toStrictEqual([null, [['/code'], null, null]]);
  world.agent(1).shows(answer('It is done.'), 'half a word');
  expect([await send(world), there(world)]).toStrictEqual(['Something is begun in the line of the agent already. Send it or take it away in its terminal.', [['/code'], null, null]]);
});

it('words that have waited and are not taken by the line wait on, and it is known why. They go with the next word of the person, once', async () => {
  const world = await atWork();
  world.agent(1).shows(answer('It is done.'), 'half a word');
  world.agent(1).is('idle');
  await seconds(30);
  expect([there(world), world.keeper.desk.terminals[0]?.toSend?.refused]).toStrictEqual([[[], '/code', 'not-taken'], 'Something is begun in the line of the agent already. Send it or take it away in its terminal.']);
  world.agent(1).shows(answer('It is done.'));
  const all = [1, 2].map(async () => (await world.keeper.command(PERSON, { kind: 'send-words-now', terminal: ONE })).refused);
  await seconds(5);
  expect([await Promise.all(all), there(world)]).toStrictEqual([[null, 'These words are on their way to the agent already.'], [['/code'], null, null]]);
});
