import type { NotNow } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Seen } from './look';
import { Repositories } from './repositories';

const seen = (head: string, commits = false): Seen => ({ head, changed: [], nested: [], mine: new Map(), counted: new Map(), history: commits ? { refused: `the commits of ${head}` } : null });
let looks: { readonly root: string; readonly before: string | null | undefined; readonly count: boolean; readonly commits?: boolean; readonly answer: (found: NotNow | Seen) => void }[] = [];
let works = false;
let all = new Repositories({ look: async () => await Promise.resolve(seen('')), works: () => false });
beforeEach(() => {
  vi.useFakeTimers();
  looks = [];
  works = false;
  all = new Repositories({ works: () => works, look: async (root, { before, ...how }) => await new Promise((resolve) => { looks.push({ root, before: before?.head, ...how, answer: resolve }); }) });
});
afterEach(() => { vi.useRealTimers(); });

async function answered(head: string): Promise<void> {
  const look = looks.at(-1);
  look?.answer(seen(head, look.commits));
  await vi.advanceTimersByTimeAsync(0);
}

describe('looking at a repository', () => {
  it('the first one who asks waits a moment for it, and then asks again', async () => {
    const first = all.look('C:\\shop');
    await vi.advanceTimersByTimeAsync(300);
    expect([await first, all.of('C:\\shop')]).toMatchObject([300, { seen: null, trouble: null }]);
    const second = all.look('c:\\SHOP');
    await answered('one');
    expect([await second, all.of('C:\\shop').seen?.head, looks.length]).toStrictEqual([null, 'one', 1]);
  });

  it('without a reason nobody looks, and with one not before its time: until then what was seen is there', async () => {
    void all.look('/shop');
    await answered('one');
    expect([await all.look('/shop'), looks.length]).toStrictEqual([null, 1]);
    all.want('/shop');
    await vi.advanceTimersByTimeAsync(2000);
    expect([await all.look('/shop'), looks.length, all.of('/shop').seen?.head]).toStrictEqual([3000, 1, 'one']);
    await vi.advanceTimersByTimeAsync(3000);
    const next = all.look('/shop');
    await answered('two');
    expect([await next, looks.length, looks[1]?.before, all.of('/shop').seen?.head]).toStrictEqual([null, 2, 'one', 'two']);
  });

  it('while an agent works there half a minute goes by, and no lines are counted', async () => {
    works = true;
    void all.look('/shop');
    await answered('one');
    all.want('/shop');
    await vi.advanceTimersByTimeAsync(5000);
    expect([await all.look('/shop'), looks.map(({ count }) => count)]).toStrictEqual([25_000, [false]]);
    works = false;
    const next = all.look('/shop');
    await answered('two');
    expect([await next, looks[1]?.count]).toStrictEqual([null, true]);
  });

  it('what the person has done themselves is looked at once, also after a look that had begun before', async () => {
    void all.look('/shop');
    const [one, other] = [all.lookNow('/shop'), all.lookNow('/shop')];
    await answered('before it');
    expect(looks).toHaveLength(2);
    await answered('after it');
    await Promise.all([one, other]);
    expect([looks.length, all.of('/shop').seen?.head]).toStrictEqual([2, 'after it']);
  });

  it('when git refuses its words are there, and what was seen before stays', async () => {
    void all.look('/shop');
    await answered('one');
    const next = all.lookNow('/shop');
    looks.at(-1)?.answer({ refused: 'index file corrupt' });
    await next;
    expect(all.of('/shop')).toMatchObject({ seen: { head: 'one' }, trouble: 'index file corrupt' });
    const last = all.lookNow('/shop');
    await answered('two');
    await last;
    expect(all.of('/shop')).toMatchObject({ seen: { head: 'two' }, trouble: null });
  });

  it('whoever opens the list of commits does not wait for the turn of this repository, and after that it is as always', async () => {
    void all.look('/shop');
    await answered('one');
    expect([await all.look('/shop'), looks.length, looks[0]?.commits]).toStrictEqual([null, 1, false]);
    const next = all.look('/shop', true);
    await answered('two');
    expect([await next, looks[1]?.commits, all.of('/shop').seen?.history]).toStrictEqual([null, true, { refused: 'the commits of two' }]);
    all.want('/shop');
    expect([await all.look('/shop', true), looks.length]).toStrictEqual([5000, 2]);
    // The person does something meanwhile, and the commits stay in sight.
    const now = all.lookNow('/shop');
    await answered('three');
    await now;
    expect([looks[2]?.commits, all.of('/shop').seen?.history]).toStrictEqual([true, { refused: 'the commits of three' }]);
    // Nobody has asked for them for long, because nothing has happened: the person was reading.
    await vi.advanceTimersByTimeAsync(600_000);
    const later = all.lookNow('/shop', true);
    await answered('four');
    await later;
    expect([looks[3]?.commits, all.of('/shop').seen?.history]).toStrictEqual([true, { refused: 'the commits of four' }]);
  });

  it('another page that wants no commits does not take them away from the one that does, and after a minute nobody counts them for nothing', async () => {
    void all.look('/shop', true);
    await answered('one');
    all.want('/shop');
    await vi.advanceTimersByTimeAsync(5000);
    const other = all.look('/shop');
    await answered('two');
    expect([await other, looks[1]?.commits, await all.look('/shop', true), looks.length]).toStrictEqual([null, true, null, 2]);
    await vi.advanceTimersByTimeAsync(60_000);
    all.want('/shop');
    const later = all.look('/shop');
    await answered('three');
    expect([await later, looks[2]?.commits]).toStrictEqual([null, false]);
  });

  it('a look that had begun without them is followed by one with them', async () => {
    void all.look('/shop');
    const first = all.look('/shop', true);
    await answered('one');
    expect([await first, looks.length]).toStrictEqual([1, 1]);
    const second = all.look('/shop', true);
    looks.at(-1)?.answer({ refused: 'index file corrupt' });
    // Nobody asks again and again when git refuses.
    expect([await second, looks[1]?.commits, looks.length]).toStrictEqual([null, true, 2]);
  });

  it('when something has certainly changed whoever asks next does not wait for its turn, also after a look that had begun before', async () => {
    works = true;
    void all.look('/shop');
    all.wantNow('/shop');
    await answered('before it');
    expect([await Promise.race([all.look('/shop'), vi.advanceTimersByTimeAsync(300)]), looks.length]).toStrictEqual([300, 2]);
    await answered('after it');
    expect([await all.look('/shop'), looks.length, all.of('/shop').seen?.head]).toStrictEqual([null, 2, 'after it']);
  });

  it('a reason may hold for several of them', async () => {
    for (const root of ['/shop', '/api']) { void all.look(root); await answered(root); }
    all.wantWhere((root) => root === '/api');
    expect([await all.look('/shop'), await all.look('/api')]).toStrictEqual([null, 5000]);
  });
});
