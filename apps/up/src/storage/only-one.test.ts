import { randomUUID } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';
import { type TheOne, onlyOne } from './only-one';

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
  await expect.poll(() => asked).toBe(1);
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
