import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { here } from '../system/here';
import { type TheOne, onlyOne, somebodyStays } from './only-one';

const ones: TheOne[] = [];
const somewhere = (): string => path.join(tmpdir(), `gripterm-one-${randomUUID()}`);
afterEach(async () => { await Promise.all(ones.splice(0).map(async (one) => { await one.leave(); })); });

async function first(folder: string, asked: Parameters<typeof onlyOne>[1] = () => undefined): Promise<TheOne> {
  const one = await onlyOne(folder, asked);
  if (one === null) throw new Error('somebody is there already');
  ones.push(one);
  return one;
}

it('the second one asks the first to show itself, and is told that it is not alone', async () => {
  const folder = somewhere();
  let asked = 0;
  await first(folder, () => { asked += 1; });
  const stays = vi.fn();
  expect(await onlyOne(folder, () => undefined, stays)).toBeNull();
  await expect.poll(() => asked, { timeout: 40_000 }).toBe(1);
  expect(stays.mock.calls).toStrictEqual([[false]]);
});

it('the second one hears that the window of the first stands before the person now', async () => {
  const folder = somewhere();
  await first(folder, async () => await Promise.resolve(true));
  const stays = vi.fn();
  expect([await onlyOne(folder, () => undefined, stays), stays.mock.calls, await somebodyStays(folder)]).toStrictEqual([null, [[true]], true]);
});

it('the second one hears which program draws the window of the first, when that one may not bring it there, and goes when it has done that', async () => {
  const folder = somewhere();
  await first(folder, async () => await Promise.resolve(4711));
  const done: unknown[] = [];
  await onlyOne(folder, () => undefined, async (stands) => { await new Promise((resolve) => { setTimeout(resolve, 20); }); done.push(stands); });
  expect(done).toStrictEqual([4711]);
});

it('the second one waits for a first that is on its way out, and then takes its place', async () => {
  const folder = somewhere();
  let asked = 0;
  const one = await first(folder, () => { asked += 1; });
  one.goes();
  let taken = false;
  const second = first(folder).then((other) => { taken = true; return other; });
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  expect([taken, asked]).toStrictEqual([false, 0]);
  await one.leave();
  await expect(second).resolves.toBeDefined();
});

it('the second one waits when the first has the folder and does not answer yet, or not any more', async () => {
  const takes = vi.spyOn(here, 'takePlace').mockReturnValueOnce(null);
  await expect(first(somewhere())).resolves.toBeDefined();
  expect(takes).toHaveBeenCalledTimes(2);
  takes.mockRestore();
});

it('nobody stays where nobody is', async () => {
  expect(await somebodyStays(somewhere())).toBe(false);
});

it('another folder is another program', async () => {
  await first(somewhere());
  await expect(first(somewhere())).resolves.toBeDefined();
});

it('the place is free again after the first has left', async () => {
  const folder = somewhere();
  const one = await first(folder);
  await one.leave();
  await expect(first(folder)).resolves.toBeDefined();
});
