import { randomUUID } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';
import { type TheOne, onlyOne, somebodyStays } from './only-one';

const ones: TheOne[] = [];
afterEach(async () => { await Promise.all(ones.splice(0).map(async (one) => { await one.leave(); })); });

async function first(folder: string, asked: () => void = () => undefined): Promise<TheOne> {
  const one = await onlyOne(folder, asked);
  if (one === null) throw new Error('somebody is there already');
  ones.push(one);
  return one;
}

it('the second one asks the first to show itself, and is told that it is not alone', async () => {
  const folder = `C:/data/${randomUUID()}`;
  let asked = 0;
  await first(folder, () => { asked += 1; });
  expect(await onlyOne(folder, () => undefined)).toBeNull();
  await expect.poll(() => asked, { timeout: 40_000 }).toBe(1);
});

it('the second one waits for a first that is on its way out, and then takes its place', async () => {
  const folder = `C:/data/${randomUUID()}`;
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

it('nobody stays where nobody is', async () => {
  expect(await somebodyStays(`C:/data/${randomUUID()}`)).toBe(false);
});

it('another folder is another program', async () => {
  await first(`C:/data/${randomUUID()}`);
  await expect(first(`C:/data/${randomUUID()}`)).resolves.toBeDefined();
});

it('the place is free again after the first has left', async () => {
  const folder = `C:/data/${randomUUID()}`;
  const one = await first(folder);
  await one.leave();
  await expect(first(folder)).resolves.toBeDefined();
});
