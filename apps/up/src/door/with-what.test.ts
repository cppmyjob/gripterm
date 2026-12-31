import type { Agent, Model, NotNow, Terminal, Works } from '@gripterm/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SILENT } from '../testing/silent';
import { type Named, WithWhat } from './with-what';

const BIG: Model = { id: 'big', full: 'maker-big-5', title: 'Big', efforts: ['low', 'high'] };
const SMALL: Model = { id: 'small', full: 'maker-small-5', title: 'Small', efforts: ['low'] };
const nameOf = ({ id, full, title }: Model): Works['model'] => ({ id, full, title });
const NOTHING: Works = { model: null, effort: null };
const plain = (kind: string): Agent => ({ kind, title: kind, command: kind, launch: async () => await Promise.resolve({ refused: 'not used here' }), ...SILENT });
/** One that says with every call what it works with. */
const FIRST: Agent = { ...plain('first'), models: { all: async () => await Promise.resolve(null), start: () => ({ args: [], env: {} }), last: async () => await Promise.resolve(NO_ONE), caller: async ({ model = null, effort = null }) => await Promise.resolve({ model, effort } as { model: string | null; effort: string | null }) } };
const NO_ONE = { model: null, effort: null };
const AGENTS = [FIRST, { ...FIRST, kind: 'second', title: 'Second' }, plain('third')];
const HERE: Terminal = { address: { machine: 'home', number: 1 }, name: 'SHOP-101', agent: 'first', folder: '/', state: { kind: 'working' }, since: 1, conversation: { id: 'c1' } };

afterEach(() => { vi.useRealTimers(); });

/** `known` was said before, and `now` is what the agent says when it is asked. */
function around({ known = [], now = null }: { readonly known?: readonly Model[]; readonly now?: readonly Model[] | 'never' | null }): { readonly asked: readonly string[]; readonly find: (named: Partial<Named>, by?: Partial<Terminal>) => Promise<NotNow | Works> } {
  const asked: string[] = [];
  const models = { known: () => known, ask: async (kind: string) => { asked.push(kind); return now === 'never' ? await new Promise<null>(() => undefined) : await Promise.resolve(now); } };
  const withWhat = new WithWhat({ agents: AGENTS, env: {}, models });
  return { asked, find: async (named, by = {}) => await withWhat.find({ ...HERE, ...by }, { agent: 'first', model: null, effort: null, about: { model: 'maker-big-5', effort: 'high' }, ...named }) };
}

describe('a terminal for which an agent names no model', () => {
  it('works with what the agent works with itself, by the name that is known, and nobody is asked for a list', async () => {
    const [knows, not] = [around({ known: [BIG] }), around({})];
    expect(await knows.find({})).toStrictEqual({ model: nameOf(BIG), effort: 'high' });
    expect(await not.find({})).toStrictEqual({ model: { id: 'maker-big-5', full: 'maker-big-5', title: 'maker-big-5' }, effort: 'high' });
    // What was chosen for its own terminal says more than what its program writes down.
    const wide = { id: 'big[1m]', full: 'maker-big-5', title: 'Big (1M)' };
    expect(await not.find({}, { works: { model: wide, effort: null, at: 1 } })).toStrictEqual({ model: wide, effort: 'high' });
    expect(await not.find({}, { works: { model: nameOf(SMALL), effort: null, at: 1 } })).toMatchObject({ model: { id: 'maker-big-5' } });
    expect([...knows.asked, ...not.asked]).toStrictEqual([]);
  });

  it('works as is usual when it is another kind of agent, or nobody knows what this one works with', async () => {
    const { find } = around({ known: [BIG] });
    expect([await find({ agent: 'second' }), await find({ about: {} }), await find({ agent: 'third' }), await find({ agent: 'nobody' })]).toStrictEqual([NOTHING, NOTHING, NOTHING, NOTHING]);
  });
});

describe('a terminal for which an agent names a model or an effort', () => {
  it('works with that. An effort alone goes with the model of the agent, and a model alone with none', async () => {
    const { find, asked } = around({ known: [BIG, SMALL] });
    expect([await find({ model: 'Small' }), await find({ effort: 'low' }), await find({ agent: 'second', effort: 'low' }), asked]).toStrictEqual([{ model: nameOf(SMALL), effort: null }, { model: nameOf(BIG), effort: 'low' }, { model: null, effort: 'low' }, []]);
  });

  it('is refused only when the agent was asked anew: there may be a new model since', async () => {
    const { find, asked } = around({ known: [BIG], now: [BIG, SMALL] });
    expect([await find({ model: 'small' }), asked]).toStrictEqual([{ model: nameOf(SMALL), effort: null }, ['first']]);
    expect(await find({ model: 'other' })).toStrictEqual({ refused: 'There is no model "other". There are: big, small.' });
    expect(await around({ now: [BIG] }).find({ model: 'big', effort: 'low' })).toStrictEqual({ model: nameOf(BIG), effort: 'low' });
  });

  it('is refused when there is no list: the agent does not answer, or not in time', async () => {
    const NO_LIST = { refused: 'Second does not say just now which models it has. Open the terminal without model and reasoning_effort: then it works as it does for the person.' };
    expect(await around({}).find({ agent: 'second', model: 'big' })).toStrictEqual(NO_LIST);
    vi.useFakeTimers();
    const late = around({ now: 'never' }).find({ agent: 'second', model: 'big' });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await late).toStrictEqual(NO_LIST);
  });

  it('is refused for one that lets nobody choose', async () => {
    expect(await around({}).find({ agent: 'third', effort: 'low' })).toStrictEqual({ refused: 'Nobody can choose a model or an effort for "third" here. Open it without them.' });
  });
});
