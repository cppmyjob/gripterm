import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Agent, Door, Launch, LaunchPlan, OfModels, Terminal } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { SILENT } from '../testing/silent';
import { type Around, cannotStart, prepare } from './prepare';

const ENV = { HOME: '/me', OLD: 'x' };
const GONE = path.join(tmpdir(), 'no such folder');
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

  it('the agent hears on which paper it will draw: on the one the window has now, and on dark paper where nobody looks', async () => {
    let paper: LaunchPlan['paper'] = 'light';
    const one = agent();
    for (const now of ['light', 'dark'] as const) { paper = now; await prepare(one, WANTED, { env: ENV, find: found, paper: () => paper }); }
    await prepare(one, WANTED, { env: ENV, find: found });
    expect(plans.map((plan) => plan.paper)).toStrictEqual(['light', 'dark', 'dark']);
  });

  it('what the agent is to begin with goes behind everything else, to one that takes it at its start', async () => {
    const takes = { beginsWith: (words: string): readonly string[] => ['--', words] };
    const started = async (over: Partial<Agent>, words: { readonly firstWords?: string | null }): Promise<unknown> => {
      const ready = await prepare(agent(over), { ...WANTED, ...words }, { env: ENV, find: found });
      return 'refused' in ready ? ready : [ready.program.args.slice(1), ready.hasWords];
    };
    expect(await Promise.all([started(takes, { firstWords: '--all' }), started(takes, { firstWords: null }), started(takes, {}), started({}, { firstWords: '--all' })])).toStrictEqual([[['--go', '--', '--all'], true], [['--go'], false], [['--go'], false], [['--go'], false]]);
  });

  it('the agent hears where Gripterm is, in its own way, before what it is to begin with. The key stands in no command line, and a proxy does not stand between them', async () => {
    const hears = { door: { args: ({ url, keyIn }: Door): readonly string[] => [`--at=${url}`, `--key-in=${keyIn}`] }, beginsWith: (words: string): readonly string[] => [words] };
    const started = async (over: Partial<Agent>, way: { readonly url: string; readonly key: string } | null, env = {}): Promise<unknown> => {
      const ready = await prepare(agent(over), { ...WANTED, firstWords: 'go' }, { env: { ...ENV, ...env }, find: found }, way);
      return 'refused' in ready ? ready : [ready.program.args.slice(2), ready.program.env, ready.hasDoor];
    };
    const [way, proxy, plain] = [{ url: 'http://here/agents', key: 'k1' }, { HTTPS_PROXY: 'http://p' }, { HOME: '/me', NEW: '1' }];
    const args = ['--at=http://here/agents', '--key-in=GRIPTERM_KEY', 'go'];
    const theWay = { GRIPTERM_KEY: 'k1', GRIPTERM_URL: 'http://here/agents' };
    expect(await started(hears, way)).toStrictEqual([args, { ...plain, ...theWay }, true]);
    expect(await started(hears, way, proxy)).toStrictEqual([args, { ...plain, ...proxy, ...theWay, NO_PROXY: '127.0.0.1' }, true]);
    expect([await started(hears, null, proxy), await started({}, way)]).toStrictEqual([[['go'], { ...plain, ...proxy }, false], [[], plain, false]]);
  });

  it('the addition to its program goes along, unless the person wants it to hear nothing of others', async () => {
    const launch = async (keepsToItself: boolean): Promise<Launch> => await Promise.resolve({ args: [], env: {}, conversation: 'c1', follow: () => () => undefined, ...(keepsToItself ? { keepsToItself } : {}) });
    const added = async (around: Partial<Around>, keepsToItself = false): Promise<unknown> => {
      const ready = await prepare(agent({ door: { args: ({ addition }) => [String(addition)] }, launch: async () => await launch(keepsToItself) }), WANTED, { env: ENV, find: found, ...around }, { url: 'u', key: 'k' });
      return 'refused' in ready ? ready : ready.program.args.at(-1);
    };
    const addition = (kind: string): string | null => (kind === 'first-agent' ? '/data/mods/first-agent' : null);
    expect([await added({ addition }), await added({ addition }, true), await added({ addition: () => null }), await added({})]).toStrictEqual(['/data/mods/first-agent', 'null', 'null', 'null']);
  });

  it('goes on with the model that was chosen, or with the one its last turn went with since: in this conversation, or in the one before', async () => {
    const [BIG, SMALL] = [{ id: 'big', full: 'maker-big-5', title: 'Big' }, { id: 'small', full: 'maker-small-5', title: 'Small' }];
    const NONE = { model: null, effort: null };
    const asked: unknown[] = [];
    const started = async (terminal: Partial<Terminal>, turns: Readonly<Record<string, { model: string | null; effort: string | null }>> = {}, has = true): Promise<unknown> => {
      const models: OfModels = {
        all: async () => await Promise.resolve(null), caller: async () => await Promise.resolve(NONE),
        start: ({ model, effort }) => ({ args: [`--model=${model?.id ?? ''}`, `--effort=${effort ?? ''}`], env: { NEW: null } }),
        last: async (conversation, after) => { asked.push([conversation, after]); return await Promise.resolve(turns[conversation] ?? NONE); },
      };
      const ready = await prepare(agent(has ? { models } : {}), { ...WANTED, ...terminal }, { env: ENV, find: found, known: () => [{ ...SMALL, efforts: [] }] });
      return 'refused' in ready ? ready : [ready.program.args.slice(1), ready.program.env, ready.works];
    };
    const works = { model: BIG, effort: 'high', at: 7 };
    const chosen = [['--go', '--model=big', '--effort=high'], { HOME: '/me' }, { model: BIG, effort: 'high' }];
    expect([await started({ works }), await started({ works }, { c1: { model: 'maker-big-5', effort: 'high' } })]).toStrictEqual([chosen, chosen]);
    expect(await started({ works: { ...works, before: 'c0' } }, { c0: { model: 'maker-small-5', effort: 'low' } })).toStrictEqual([['--go', '--model=small', '--effort=low'], { HOME: '/me' }, { model: SMALL, effort: 'low' }]);
    expect(asked).toStrictEqual([['c1', 7], ['c1', 7], ['c1', 7], ['c0', 7]]);
    // Started over: nothing was said yet in the new one.
    expect(await started({ conversation: null, works })).toStrictEqual(chosen);
    // Where nobody has chosen anything, the agent works with what is usual, and nobody looks into its files.
    expect([await started({}), await started({ works }, {}, false), asked.length]).toStrictEqual([[['--go'], { HOME: '/me', NEW: '1' }, null], [['--go'], { HOME: '/me', NEW: '1' }, null], 4]);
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
    ['the folder is gone', { ...WANTED, folder: GONE }, found, `There is no folder "${GONE}".`],
    ['the folder could be anywhere', { ...WANTED, folder: 'shop' }, found, 'Write the whole path of the folder: "shop" could be anywhere.'],
  ])('a person is told why it cannot be, when %s', async (_why, wanted, find, refused) => {
    expect(await prepare(agent(), wanted, { env: ENV, find })).toStrictEqual({ refused });
    expect(await cannotStart(agent(), { folder: wanted.folder, words: '' }, { env: ENV, find })).toBe(refused);
  });

  it('the agent may say that it is better not to', async () => {
    const careful = agent({ launch: async () => await Promise.resolve({ refused: 'It is open somewhere else.' }) });
    expect(await prepare(careful, WANTED, { env: ENV, find: found })).toStrictEqual({ refused: 'It is open somewhere else.' });
  });

  it('nothing stands in the way', async () => {
    expect(await cannotStart(agent(), { folder: tmpdir(), words: 'go on' }, { env: ENV, find: found })).toBeNull();
  });

  it.runIf(process.platform === 'win32')('a path in the way of another shell could be anywhere too', async () => {
    expect(await cannotStart(agent(), { folder: '/c/Users', words: '' }, { env: ENV, find: found })).toBe('Write the whole path of the folder: "/c/Users" could be anywhere.');
  });

  it('words that have to be typed are one line and not a whole text. Whoever takes them at its start takes any', async () => {
    const why = async (words: string, over: Partial<Agent> = {}): Promise<string | null> => await cannotStart(agent(over), { folder: tmpdir(), words }, { env: ENV, find: found });
    const refused = 'First Agent takes one line of at most 500 signs to begin with. Write the task into a file and name that file here.';
    expect([await why('a'.repeat(500)), await why('a'.repeat(501)), await why('a\nb'), await why('a\tb'), await why('a\nb', { beginsWith: (words) => [words] })]).toStrictEqual([null, refused, refused, refused, null]);
  });
});
