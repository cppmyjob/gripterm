import type { Errand } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AboutServers } from './about-servers';
import { Errands } from './errands';
import type { Bringing, End, Trip } from './to-server';

type Asked = Parameters<Errands['begin']>[0];
const ASKED: Asked = { folder: 'C:\\work\\shop', what: 'push', branch: 'main', head: '1a2b', servers: ['origin', 'mine'], theirs: '0f0f' };
const FAILED: End = { state: 'failed', words: 'no\nreally not' };

let told: (readonly Errand[])[] = [];
let lines: string[] = [];
let calls: { readonly what: string; readonly trip: Trip; readonly rest: readonly unknown[]; readonly end: (end: End) => void; readonly fall: (error: unknown) => void }[] = [];
let works = false;
let over: string[] = [];
let errands: Errands;
beforeEach(() => {
  vi.useFakeTimers();
  told = [];
  lines = [];
  calls = [];
  works = false;
  over = [];
  const goes = (what: string) => async (trip: Trip, ...rest: readonly unknown[]): Promise<End> => await new Promise((resolve, reject) => { calls.push({ what, trip, rest, end: resolve, fall: reject }); });
  errands = new Errands({ server: { check: goes('check'), pull: goes('pull'), push: goes('push') }, about: () => new AboutServers(), works: () => works, over: (folder) => { over.push(folder); }, tell: (all) => { told.push(all); }, journal: (line) => { lines.push(line); } });
});
afterEach(() => { vi.useRealTimers(); });

const last = (): readonly string[] => (told.at(-1) ?? []).map(({ what, state, words }) => `${what} ${state}: ${words}`);
async function ends(end: End): Promise<void> {
  calls.at(-1)?.end(end);
  await vi.advanceTimersByTimeAsync(0);
}
const isStopped = (): boolean | undefined => calls.at(-1)?.trip.stop.aborted;

describe('an errand', () => {
  it('goes to the servers that were named, with what the person has seen, and everybody hears how it goes', async () => {
    expect([errands.begin(ASKED), last(), errands.now]).toStrictEqual([{}, ['push runs: '], [{ folder: ASKED.folder, what: 'push', state: 'runs', words: '' }]]);
    expect(calls[0]).toMatchObject({ what: 'push', trip: { root: ASKED.folder, shown: { branch: 'main', head: '1a2b', theirs: '0f0f' } }, rest: ['origin'] });
    // Git tells it many times a second.
    for (const percent of [10, 20, 30]) calls[0]?.trip.hears(`Writing objects: ${percent}%\r`);
    expect(told).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    calls[0]?.trip.hears('\n');
    await vi.advanceTimersByTimeAsync(400);
    expect([told.length, last()]).toStrictEqual([2, ['push runs: Writing objects: 30%']]);
    await ends({ state: 'done', words: 'It is there.' });
    expect([last(), lines]).toStrictEqual([['push done: It is there.'], ['push in shop, main: done']]);
    calls[0]?.trip.hears('A server that a hook has started\n');
    await vi.advanceTimersByTimeAsync(60_000);
    expect([told.length, errands.now[0]?.words, over]).toStrictEqual([3, 'It is there.', [ASKED.folder]]);
  });

  it('asks every server, and brings something from the first one', async () => {
    errands.begin({ ...ASKED, what: 'check' });
    expect(calls.at(-1)).toMatchObject({ what: 'check', rest: [['origin', 'mine']] });
    await ends({ state: 'done', words: '' });
    errands.begin({ ...ASKED, what: 'pull', servers: [] });
    const [server, how] = calls.at(-1)?.rest ?? [];
    works = true;
    expect([server, (how as Bringing).isSure, (how as Bringing).works()]).toStrictEqual(['', false, true]);
  });

  it('that has asked the person something goes on with the same when they are sure, and with nothing when it has not', async () => {
    const nobody = { refused: 'Nobody asks that any more. Look at it again.' };
    expect(errands.goOn(ASKED.folder)).toStrictEqual(nobody);
    errands.begin({ ...ASKED, what: 'pull' });
    expect(errands.goOn(ASKED.folder)).toStrictEqual(nobody);
    await ends({ state: 'asks', words: 'An agent works there.' });
    expect([errands.goOn('c:\\work\\SHOP'), last()]).toStrictEqual([{}, ['pull runs: ']]);
    expect(calls.at(-1)).toMatchObject({ what: 'pull', trip: { shown: { branch: 'main', head: '1a2b' } }, rest: ['origin', { isSure: true }] });
  });

  it('that hears nothing for five seconds may wait for the person, until it hears something again', async () => {
    errands.begin(ASKED);
    calls[0]?.trip.hears('Connecting\n');
    await vi.advanceTimersByTimeAsync(4800);
    expect(last()).toStrictEqual(['push runs: Connecting']);
    await vi.advanceTimersByTimeAsync(400);
    expect(last()).toStrictEqual(['push waits: Connecting']);
    calls[0]?.trip.hears('Writing\n');
    await vi.advanceTimersByTimeAsync(200);
    expect(last()).toStrictEqual(['push runs: Writing']);
  });

  it('is told in whole lines: an address may come in two pieces, with half a password in each', async () => {
    errands.begin(ASKED);
    for (const piece of ['Connecting\nto https://ann:sec', 'ret@example.com/shop.git\nnow']) {
      calls[0]?.trip.hears(piece);
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(told.map(([one]) => one?.words)).toStrictEqual(['', 'Connecting', 'to https://example.com/shop.git']);
  });

  it('is the only one in its folder, whatever letters somebody writes that with. How the last one has ended goes with the next', async () => {
    errands.begin(ASKED);
    expect(errands.begin({ ...ASKED, folder: 'c:\\WORK\\shop', what: 'check' })).toStrictEqual({ refused: 'Something else is under way here. Wait for its end, or stop it.' });
    expect(errands.begin({ ...ASKED, folder: 'C:\\work\\api', what: 'check' })).toStrictEqual({});
    calls[0]?.end(FAILED);
    await vi.advanceTimersByTimeAsync(0);
    expect(last()).toStrictEqual(['push failed: no\nreally not', 'check runs: ']);
    expect(lines).toStrictEqual(['push in shop, main: failed, no\nreally not']);
    errands.begin({ ...ASKED, what: 'pull' });
    expect(last()).toStrictEqual(['pull runs: ', 'check runs: ']);
  });

  it('that falls over something nobody has thought of says so', async () => {
    for (const [why, words] of [[new Error('The disk is on fire.'), 'The disk is on fire.'], ['smoke', 'smoke']] as const) {
      errands.begin(ASKED);
      calls.at(-1)?.fall(why);
      await vi.advanceTimersByTimeAsync(0);
      expect(last()).toStrictEqual([`push failed: ${words}`]);
    }
  });
});

describe('somebody who does not want it any more', () => {
  it('stops it, and when it is over its end is taken away', async () => {
    errands.begin(ASKED);
    expect([await errands.cancel('c:\\work\\SHOP'), isStopped()]).toStrictEqual([{}, true]);
    await ends(FAILED);
    expect([await errands.cancel(ASKED.folder), last()]).toStrictEqual([{}, []]);
    expect(await errands.cancel(ASKED.folder)).toStrictEqual({});
  });

  /** One that has begun to change files. From then on it is known whether they are done. */
  function merges(): { isDone: boolean } {
    const files = { isDone: false };
    errands.begin({ ...ASKED, what: 'pull' });
    (calls.at(-1)?.rest[1] as Bringing).merges(async () => await Promise.resolve(files.isDone));
    return files;
  }

  it('what changes files goes on until they are done, and then it can be stopped', async () => {
    const files = merges();
    expect([await errands.cancel(ASKED.folder), isStopped()]).toStrictEqual([{ refused: 'The files are being changed now, and that goes to its end.' }, false]);
    files.isDone = true;
    expect([await errands.cancel(ASKED.folder), isStopped()]).toStrictEqual([{}, true]);
    await ends({ state: 'done', words: '' });
    // The next one has changed nothing yet.
    errands.begin({ ...ASKED, what: 'pull' });
    expect([await errands.cancel(ASKED.folder), isStopped()]).toStrictEqual([{}, true]);
  });

  it('a window that is closed waits for the same, and what changes nothing is stopped in that very moment', async () => {
    const files = merges();
    const pull = calls.at(-1);
    errands.begin({ ...ASKED, folder: 'C:\\work\\api' });
    let isClosed = false;
    const closing = errands.close().then(() => { isClosed = true; });
    expect([isStopped(), pull?.trip.stop.aborted]).toStrictEqual([true, false]);
    await ends(FAILED);
    await vi.advanceTimersByTimeAsync(60_000);
    expect([isClosed, pull?.trip.stop.aborted]).toStrictEqual([false, false]);
    files.isDone = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect([isClosed, pull?.trip.stop.aborted]).toStrictEqual([false, true]);
    pull?.end({ state: 'done', words: '' });
    await closing;
    expect(isClosed).toBe(true);
  });

  it('but not for ever: after an hour nobody believes any more that they will be done', async () => {
    merges();
    const pull = calls.at(-1);
    const closing = errands.close();
    await vi.advanceTimersByTimeAsync(3_590_000);
    expect(pull?.trip.stop.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(pull?.trip.stop.aborted).toBe(true);
    pull?.end(FAILED);
    await vi.advanceTimersByTimeAsync(1000);
    await closing;
  });
});
