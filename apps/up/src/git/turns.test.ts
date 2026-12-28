import { expect, it } from 'vitest';
import { Turns } from './turns';

it('no more than so many work at once, everybody gets a turn, and a failure does not keep its place', async () => {
  const turns = new Turns(2);
  let [busy, most] = [0, 0];
  const work = (number: number) => async (): Promise<number> => {
    busy += 1;
    most = Math.max(most, busy);
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    busy -= 1;
    if (number === 1) throw new Error('no');
    return number;
  };
  const results = await Promise.allSettled([0, 1, 2, 3, 4].map(async (number) => await turns.take(work(number))));
  expect([most, results.map((result) => (result.status === 'fulfilled' ? result.value : 'failed'))]).toStrictEqual([2, [0, 'failed', 2, 3, 4]]);
  expect(await turns.take(work(7))).toBe(7);
});
