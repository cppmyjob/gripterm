import type { Author } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTER } from '../testing/watched-agent';
import { ONE, PERSON, TWO, wholeDesk } from '../testing/whole-desk';

const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };
const FIRST: Author = { kind: 'agent', terminal: ONE };
type World = Awaited<ReturnType<typeof wholeDesk>>;

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

/** The first agent has opened the second terminal, which is to close by itself, and that has given its answer and has come to rest. */
async function answered({ typed = [], isAsked = false }: { readonly typed?: readonly string[]; readonly isAsked?: boolean } = {}): Promise<World> {
  const world = await wholeDesk();
  await world.keeper.command(FIRST, { kind: 'open', name: 'the test', agent: 'first', folder: '/', words: 'run the tests', answers: ['passed'], closes: true });
  await seconds(0);
  if (isAsked) {
    world.agent(2).shows({ kind: 'choice', words: 'Trust this folder?' });
    await seconds(1);
    world.agent(2).typed(ENTER);
    await seconds(0);
    world.agent(2).shows({ kind: 'nothing' });
  }
  world.agent(2).is('idle');
  for (const key of typed) world.agent(2).typed(key);
  world.agent(2).is('working');
  await seconds(5);
  await world.keeper.command({ kind: 'agent', terminal: TWO }, { kind: 'answer', terminal: TWO, answer: 'passed' });
  world.agent(2).is('idle');
  world.agent(2).shows({ kind: 'answer', paragraphs: ['All is well.'], isWhole: true });
  await seconds(1);
  return world;
}
const there = ({ keeper }: World): readonly [number, number] => [keeper.desk.terminals.length, keeper.desk.leaving?.length ?? 0];

it('a terminal that is to close by itself goes a moment after its work is done. For ten seconds it can be had back, and then it is over. One that was had back stays, and so does one the person has said something to. With the window nothing closes any more', async () => {
  const world = await answered();
  const seen = [there(world)];
  for (const later of [5, 9, 2]) { await seconds(later); seen.push(there(world)); }
  expect(seen).toStrictEqual([[2, 0], [1, 1], [1, 1], [1, 0]]);
  const [back, spoken] = [await answered(), await answered({ typed: [ENTER] })];
  await seconds(5);
  await back.keeper.command(PERSON, { kind: 'bring-back', terminal: TWO });
  const closed = await answered();
  closed.keeper.close();
  await seconds(60);
  expect([there(back), there(spoken), there(closed)]).toStrictEqual([[2, 0], [2, 0], [2, 0]]);
});

it('one goes too in which the person has only said that the agent may work in that folder', async () => {
  const world = await answered({ isAsked: true });
  await seconds(5);
  expect(there(world)).toStrictEqual([1, 1]);
});

it('as long as the person is busy there it waits', async () => {
  const world = await answered();
  world.agent(2).uses(true);
  await seconds(30);
  const before = there(world);
  world.agent(2).uses(false);
  await seconds(6);
  expect([before, there(world)]).toStrictEqual([[2, 0], [1, 1]]);
});

it('and as long as they have it before them, however long nothing moves there, also when its program has ended. It goes when they have looked at something else for a moment', async () => {
  const inFront = async (): Promise<World> => { const world = await answered(); world.keeper.view('page', TWO); return world; };
  const [read, ended] = [await inFront(), await inFront()];
  ended.agent(2).news({ kind: 'ended', code: 0, why: null });
  await seconds(90);
  const before = [there(read), there(ended)];
  // Whoever only passes by another one has not gone.
  read.keeper.view('page', ONE);
  await seconds(3);
  read.keeper.view('page', TWO);
  await seconds(3);
  for (const { keeper } of [read, ended]) keeper.view('page', ONE);
  await seconds(4);
  const soon = [there(read), there(ended)];
  await seconds(2);
  expect([before, soon, [there(read), there(ended)]]).toStrictEqual([[[2, 0], [2, 0]], [[2, 0], [2, 0]], [[1, 1], [1, 1]]]);
});

it('so it does as long as a page says that the person is in the middle of something with it, and until that page is gone', async () => {
  const told = await answered();
  told.keeper.hold('page', [TWO]);
  const gone = await answered();
  gone.keeper.hold('page', [TWO]);
  await seconds(30);
  const before = [there(told), there(gone)];
  told.keeper.hold('page', []);
  gone.keeper.leave('page');
  await seconds(6);
  expect([before, there(told), there(gone)]).toStrictEqual([[[2, 0], [2, 0]], [1, 1], [1, 1]]);
});

describe('one that an agent wants closed at once', () => {
  /** The first agent has opened the second terminal, and that is at work. */
  async function working(): Promise<World> {
    const world = await wholeDesk();
    await world.keeper.command(FIRST, { kind: 'open', name: 'the test', agent: 'first', folder: '/', words: 'run the tests' });
    await seconds(0);
    world.agent(2).is('idle', 'working');
    return world;
  }
  const wants = async ({ keeper }: World): Promise<string | null> => (await keeper.command(FIRST, { kind: 'end', terminal: ONE, other: 2, when: 'now' })).refused;

  it('goes at once, also in the middle of its work. The list tells of it for ten seconds', async () => {
    const world = await working();
    expect([await wants(world), there(world), world.keeper.desk.leaving?.[0]?.isOver]).toStrictEqual([null, [1, 1], true]);
    await seconds(10);
    expect(there(world)).toStrictEqual([1, 0]);
  });

  it('stays as long as the person looks at it, or has begun words for it below a file, and goes then at once', async () => {
    const [looks, holds] = [await working(), await working()];
    looks.keeper.view('page', TWO);
    holds.keeper.hold('page', [TWO]);
    for (const world of [looks, holds]) await wants(world);
    await seconds(60);
    const before = [there(looks), there(holds)];
    looks.keeper.view('page', ONE);
    holds.keeper.hold('page', []);
    await seconds(0);
    expect([before, there(looks), there(holds)]).toStrictEqual([[[2, 0], [2, 0]], [1, 1], [1, 1]]);
  });

  it('may be closed too when it was only started again in the morning: that is no deed of the person', async () => {
    const [morning, again] = [await working(), await working()];
    for (const world of [morning, again]) world.agent(2).news({ kind: 'ended', code: 0, why: null });
    morning.keeper.raise([TWO]);
    await again.keeper.command(PERSON, { kind: 'restart', terminal: TWO, fresh: false });
    expect([await wants(morning), await wants(again)]).toStrictEqual([null, 'The person has taken part there. Ask them to close it.']);
  });

  it('waits a moment when they have just pressed something there: the agent may not have taken up yet what they have sent', async () => {
    const [sent, scrolled] = [await working(), await working()];
    for (const world of [sent, scrolled]) { world.agent(2).uses(true); await wants(world); }
    await seconds(1);
    const before = [there(sent), there(scrolled)];
    sent.agent(2).news({ kind: 'answered' });
    for (const world of [sent, scrolled]) world.agent(2).uses(false);
    await seconds(1);
    expect([before, there(sent), there(scrolled)]).toStrictEqual([[[2, 0], [2, 0]], [2, 0], [1, 1]]);
  });

  it('stays for good when they do something there meanwhile', async () => {
    const world = await working();
    world.keeper.view('page', TWO);
    await wants(world);
    world.agent(2).news({ kind: 'line', isBegun: true });
    world.keeper.view('page', ONE);
    await seconds(60);
    expect([there(world), await wants(world)]).toStrictEqual([[2, 0], 'The person has taken part there. Ask them to close it.']);
  });
});
