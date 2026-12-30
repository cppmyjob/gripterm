import { tmpdir } from 'node:os';
import type { Agent, LaunchPlan } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { SILENT } from '../testing/silent';
import { cannotStart, prepare } from './prepare';

const ENV = { HOME: '/me', OLD: 'x' };
const WANTED = { written: { name: 'the shop', at: 7, conversation: 'c1', isKnown: true }, folder: tmpdir(), conversation: { id: 'c1' } };

let plans: LaunchPlan[] = [];
const agent = (over: Partial<Agent> = {}): Agent => {
  plans = [];
  return {
    kind: 'first-agent', title: 'First Agent', command: 'first',
    launch: async (plan) => {
      plans.push(plan);
      return await Promise.resolve({ args: ['--go'], env: { OLD: null, NEW: '1' }, conversation: 'c1', follow: () => () => undefined });
    },
    ...SILENT,
    ...over,
  };
};
const found = async (): Promise<{ file: string; before: string[] }> => await Promise.resolve({ file: process.execPath, before: ['script.js'] });
const nowhere = async (): Promise<null> => await Promise.resolve(null);

describe('before a program is started', () => {
  it('everything it needs is put together', async () => {
    const ready = await prepare(agent(), WANTED, { env: ENV, find: found });
    if ('refused' in ready) throw new Error(ready.refused);
    expect(ready.program).toStrictEqual({ file: process.execPath, args: ['script.js', '--go'], folder: tmpdir(), env: { HOME: '/me', NEW: '1' } });
    expect(ready.launch.conversation).toBe('c1');
    expect(plans[0]).toMatchObject({ name: { words: 'the shop', isKnown: true }, folder: tmpdir(), conversation: { id: 'c1' }, env: ENV });
    expect(plans[0]?.freshId).toMatch(/^[\da-f-]{36}$/u);
  });

  it('what the agent is to begin with goes behind everything else, to one that takes it at its start', async () => {
    const takes = { beginsWith: (words: string): readonly string[] => ['--', words] };
    const started = async (over: Partial<Agent>, words: { readonly firstWords?: string | null }): Promise<unknown> => {
      const ready = await prepare(agent(over), { ...WANTED, ...words }, { env: ENV, find: found });
      return 'refused' in ready ? ready : [ready.program.args.slice(1), ready.hasWords];
    };
    expect(await Promise.all([started(takes, { firstWords: '--all' }), started(takes, { firstWords: null }), started(takes, {}), started({}, { firstWords: '--all' })])).toStrictEqual([[['--go', '--', '--all'], true], [['--go'], false], [['--go'], false], [['--go'], false]]);
  });

  it('the agent can ask its own program, in the same folder, with a change of its own', async () => {
    const ready = await prepare(agent(), WANTED, { env: ENV, find: async () => await Promise.resolve({ file: process.execPath, before: ['-e', 'process.stdout.write([process.env.HOME, process.env.OLD, process.env.NEW, process.argv.at(-1)].join(" "))'] }) });
    if ('refused' in ready) throw new Error(ready.refused);
    // Nobody waits longer than five seconds for an answer, and Windows may need more to start a program when checks run beside each other.
    await expect.poll(async () => await ready.ask(['last']), { timeout: 25_000 }).toBe('/me x  last');
    await expect.poll(async () => await ready.ask(['last'], { NEW: 'two' }), { timeout: 25_000 }).toBe('/me x two last');
  });

  it.each([
    ['the program is not on this computer', WANTED, nowhere, 'First Agent is not on this computer. Install it, then try again: Gripterm looks for "first".'],
    ['the folder is gone', { ...WANTED, folder: '/no/such/folder' }, found, 'There is no folder "/no/such/folder".'],
    ['the folder could be anywhere', { ...WANTED, folder: 'shop' }, found, 'Write the whole path of the folder: "shop" could be anywhere.'],
  ])('a person is told why it cannot be, when %s', async (_why, wanted, find, refused) => {
    expect(await prepare(agent(), wanted, { env: ENV, find })).toStrictEqual({ refused });
    expect(await cannotStart(agent(), wanted.folder, { env: ENV, find })).toBe(refused);
  });

  it('the agent may say that it is better not to', async () => {
    const careful = agent({ launch: async () => await Promise.resolve({ refused: 'It is open somewhere else.' }) });
    expect(await prepare(careful, WANTED, { env: ENV, find: found })).toStrictEqual({ refused: 'It is open somewhere else.' });
  });

  it('nothing stands in the way', async () => {
    expect(await cannotStart(agent(), tmpdir(), { env: ENV, find: found })).toBeNull();
  });
});
