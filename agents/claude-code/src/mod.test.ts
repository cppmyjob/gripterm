import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** As much of the interface of Claude Code as the addition uses. What the real one does with it the trials of the whole program show. */
interface Interface {
  readonly env: { readonly get: (name: string) => Promise<string | undefined> };
  readonly session: { readonly id: () => Promise<string>; readonly send: (message: unknown) => Promise<{ readonly isDelivered: boolean }> };
  readonly prompt: { readonly submit: (words: unknown) => Promise<{ readonly text?: string; readonly drop?: string }> };
  readonly http: { readonly fetch: (url: string, how: { readonly headers: Readonly<Record<string, string>>; readonly body: string; readonly timeoutMs: number }) => Promise<{ readonly ok: boolean; readonly status: number; readonly text: string }> };
  readonly clock: { readonly after: (ms: number, then: () => void) => void; readonly sleep: (ms: number, how?: { readonly signal?: AbortSignal }) => Promise<void> };
}
type Next = ((event: unknown) => Promise<unknown>) & { readonly signal: AbortSignal };
type Hook = (of: Interface, event: object, next: Next) => Promise<unknown>;

const { register } = await vi.importActual<{ readonly register: (on: (event: string, hook: Hook) => void) => void }>('../mod/hooks/register.js');

const WAY = { GRIPTERM_URL: 'http://127.0.0.1:7/agents', GRIPTERM_KEY: 'k1' };
const HOLDS: unique symbol = Symbol('nobody answers yet');
type Answer = Readonly<Record<string, unknown>> | number | typeof HOLDS;

/** What the door answers to the question what there is to do, one after the other. Then it holds every one. */
let answers: Answer[] = [];
/** And before the next step: whether something comes now. */
let comes: ('message' | 'words')[] = [];
/** So long it waits for that answer. */
let within: number[] = [];
let heard: unknown[] = [];
let did: unknown[] = [];
let env: Readonly<Record<string, string>> = WAY;
let session = 'c1';
let drop: string | undefined;
let sends: () => Promise<{ readonly isDelivered: boolean }>;
/** One question that is held, and the way to answer it. */
let orders: (given: Readonly<Record<string, unknown>>) => void = () => undefined;
const hooks = new Map<string, Hook>();

const engine: Interface = {
  env: { get: async (name) => await Promise.resolve(env[name]) },
  session: { id: async () => await Promise.resolve(session), send: async (message) => { did.push(message); return await sends(); } },
  prompt: { submit: async (words) => { did.push(words); return await Promise.resolve(drop === undefined ? { text: 'x' } : { drop }); } },
  http: {
    fetch: async (url, { headers, body, timeoutMs }) => {
      const letter = JSON.parse(body) as Readonly<Record<string, unknown>>;
      heard.push('done' in letter ? letter : { ...letter, beside: true });
      expect([url, headers.Authorization]).toStrictEqual(['http://127.0.0.1:7/agents/carrier', 'Bearer k1']);
      const isEnd = 'hears' in letter;
      if (isEnd) within.push(timeoutMs);
      const answer = 'done' in letter ? answers.shift() ?? HOLDS : isEnd ? { comes: comes.shift() } : {};
      const said = (words: Readonly<Record<string, unknown>>): { ok: boolean; status: number; text: string } => ({ ok: true, status: 200, text: JSON.stringify(words) });
      if (answer === HOLDS) return await new Promise((resolve) => { orders = (given) => { resolve(said(given)); }; });
      if (answer === 0) throw new Error('nobody is there');
      return await Promise.resolve(typeof answer === 'number' ? { ok: false, status: answer, text: '' } : said(answer));
    },
  },
  clock: {
    after: (ms, then) => { setTimeout(then, ms); },
    sleep: async (ms, { signal } = {}) => { await new Promise<void>((resolve, reject) => { setTimeout(resolve, ms); signal?.addEventListener('abort', () => { reject(new Error('aborted')); }); }); },
  },
};
/** What the program does when nobody stands in its way, and whether the person has stopped that. */
const after = (rest: unknown = 'the rest', signal = new AbortController().signal): Next => Object.assign(async () => await Promise.resolve(rest), { signal });
const happens = async (event: string, what: object = {}, next = after()): Promise<unknown> => await hooks.get(event)?.(engine, what, next);
const settles = async (ms = 0): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
/** What was said beside the questions what there is to do. */
const NAMES: ReadonlySet<string> = new Set(['beside', 'first', 'id']);
const KEPT_OUT = { consumed: 'Gripterm brings it when the agent can hear it' };
const beside = (): readonly unknown[] => heard.filter((one) => 'beside' in (one as object)).map((one) => Object.fromEntries(Object.entries(one as object).filter(([name]) => !NAMES.has(name))));

beforeEach(() => {
  vi.useFakeTimers();
  [answers, comes, within, heard, did, env, session, drop] = [[], [], [], [], [], WAY, 'c1', undefined];
  sends = async () => await Promise.resolve({ isDelivered: true });
  hooks.clear();
  register((event, hook) => { hooks.set(event, hook); });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the addition that brings messages', () => {
  const ASKS = { first: 'c1', id: 'c1', done: null };

  it('asks what to do from the first moment, brings the words to the other conversation, and says with the next question what has come of it', async () => {
    answers = [{}, { order: 7, send: { to: 'c9', text: 'Look at this' } }, { order: 8, send: { to: 'gone', text: 'and this' } }];
    sends = async () => await Promise.resolve({ isDelivered: did.length === 1 });
    expect(await happens('session.start')).toBe('the rest');
    expect(heard).toStrictEqual([]);
    await settles();
    expect(did).toStrictEqual([{ to: { sessionId: 'c9' }, text: 'Look at this' }, { to: { sessionId: 'gone' }, text: 'and this' }]);
    expect(heard).toStrictEqual([ASKS, ASKS, { ...ASKS, done: { order: 7, isDelivered: true } }, { ...ASKS, done: { order: 8, isDelivered: false } }]);
  });

  it('says that nothing was brought when its program has failed with that', async () => {
    answers = [{ order: 7, send: { to: 'c9', text: 'Look at this' } }];
    sends = async () => await Promise.reject(new Error('no such way'));
    await happens('session.start');
    await settles();
    expect(heard.at(-1)).toStrictEqual({ ...ASKS, done: { order: 7, isDelivered: false } });
  });

  it.each([['has entered', undefined, true], ['was thrown away', 'the person has stopped it', false]])('tells its own agent what Gripterm has to say, and asks on meanwhile. That it %s is said by itself', async (_what, dropped, isDelivered) => {
    drop = dropped;
    answers = [{ order: 7, submit: { text: 'Gripterm, not the person: x' } }];
    await happens('session.start');
    await settles();
    expect([did, heard.length]).toStrictEqual([[{ text: 'Gripterm, not the person: x', wait: false }], 2]);
    await settles(100);
    expect(beside()).toStrictEqual([{ since: { order: 7, isDelivered } }]);
  });

  it.each<[string, number, number]>([['nobody answers', 0, 1000], ['the door is not well', 500, 1000], ['another program does that here', 409, 5000]])('asks again after a while when %s', async (_what, status, ms) => {
    answers = [status, status];
    await happens('session.start');
    await settles(ms - 1);
    expect(heard.length).toBe(1);
    await settles(ms + 1);
    expect(heard.length).toBe(3);
  });

  it.each([401, 403])('asks no more when it is sent away with %d', async (status) => {
    answers = [status];
    await happens('session.start');
    await settles(60_000);
    expect(heard.length).toBe(1);
  });

  it('says that a conversation is over, and names the next one. By the first it is known still', async () => {
    await happens('session.start');
    await settles();
    expect(await happens('session.end', { reason: 'clear' })).toBe('the rest');
    expect(heard.at(-1)).toStrictEqual({ first: 'c1', id: 'c1', left: 'clear', beside: true });
    // Its module may hear of a start once more. It asks already.
    session = 'c2';
    await happens('session.start');
    await settles();
    expect(heard.length).toBe(2);
  });

  it('asks nobody in a program that was not started in Gripterm, and holds nothing up there', async () => {
    env = {};
    const message = { origin: { kind: 'peer', plugin: 'gripterm' }, text: '(Message 7 from t1 in Gripterm.)' };
    expect([await happens('session.start'), await happens('tool.call'), await happens('classic.PostToolBatch'), await happens('session.receive', message), await happens('session.end', { reason: 'other' })]).toStrictEqual(Array.from({ length: 5 }, () => 'the rest'));
    await settles(60_000);
    expect(heard).toStrictEqual([]);
  });
});

describe('a message that arrives', () => {
  const MESSAGE = { origin: { kind: 'peer', plugin: 'gripterm' }, text: 'Is (Message 3 from t4 in Gripterm.) the old one?\n\n(Message 7 from t1 in Gripterm. To answer call send_message of gripterm.)' };
  const [TURN, OVER] = [async (): Promise<unknown> => await happens('turn.start'), async (reason = 'answer'): Promise<unknown> => await happens('turn.complete', { reason })];
  beforeEach(async () => { await happens('session.start'); await settles(); });

  it('is let in when its agent is at rest, and Gripterm hears that by its number', async () => {
    expect([await happens('session.receive', MESSAGE), beside()]).toStrictEqual(['the rest', [{ came: 7 }]]);
    await TURN();
    await OVER();
    expect([await happens('session.receive', MESSAGE), beside().at(-1)]).toStrictEqual(['the rest', { came: 7 }]);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['its agent may be saying its last words', TURN],
    ['the person has stopped it', async () => { await TURN(); return await OVER('aborted'); }],
    ['the person has said No to what it wanted to do', async () => { await TURN(); await happens('tool.call', { tool: 'Write' }, after('no', AbortSignal.abort())); return await OVER(); }],
  ])('is kept out when %s: it would begin another turn, over what the person is to see', async (_when, before) => {
    await before();
    expect([await happens('session.receive', MESSAGE), beside()]).toStrictEqual([KEPT_OUT, [{ missed: 7 }]]);
    // The next turn of the person makes it as it was.
    await TURN();
    await OVER();
    expect(await happens('session.receive', MESSAGE)).toBe('the rest');
    // So does another conversation: nobody has stopped anything in that.
    await before();
    await happens('session.end', { reason: 'clear' });
    expect(await happens('session.receive', MESSAGE)).toBe('the rest');
  });

  it('of anybody else, or for a helper of the agent, is no matter of this one', async () => {
    await TURN();
    for (const other of [{ ...MESSAGE, origin: { kind: 'peer' } }, { ...MESSAGE, agentId: 'a1' }, { ...MESSAGE, text: 'without a number' }]) expect(await happens('session.receive', other)).toBe('the rest');
    await happens('turn.start', { agentId: 'a1' });
    await OVER();
    await happens('turn.start', { agentId: 'a1' });
    expect([beside(), await happens('session.receive', MESSAGE)]).toStrictEqual([[], 'the rest']);
    await happens('turn.complete', { agentId: 'a1', reason: 'aborted' });
    expect(await happens('session.receive', MESSAGE)).toBe('the rest');
  });

  it('is let in also when Gripterm does not answer', async () => {
    answers = [];
    vi.spyOn(engine.http, 'fetch').mockRejectedValue(new Error('nobody is there'));
    expect(await happens('session.receive', MESSAGE)).toBe('the rest');
  });
});

describe('the next step of a turn', () => {
  const message = (number: number): object => ({ origin: { kind: 'peer', plugin: 'gripterm' }, text: `x\n\n(Message ${number} from t1 in Gripterm.)` });
  beforeEach(async () => { await happens('session.start'); await settles(); await happens('turn.start'); });
  /** All tools of a reply are over. Says for how long the next step was held. Undefined as long as it is. */
  function ends(signal = new AbortController().signal, rest: object = {}): { held: number | undefined } {
    const [from, end] = [Date.now(), { held: undefined as number | undefined }];
    void happens('classic.PostToolBatch', { tool_calls: [] }, after(rest, signal)).then((result) => { expect(result).toBe(rest); end.held = Date.now() - from; });
    return end;
  }

  it('waits for nothing when there is nothing', async () => {
    const end = ends();
    await settles();
    expect([end.held, beside()]).toStrictEqual([0, [{ hears: true }]]);
  });

  it('is not there yet when one of several tools is over, for the person may still say No to another one, nor when a hook of theirs ends the turn', async () => {
    comes = ['message'];
    expect([await happens('tool.call', { tool: 'Read' }), await happens('session.receive', message(7))]).toStrictEqual(['the rest', KEPT_OUT]);
    const over = [ends(undefined, { block: 'enough' }), ends(undefined, { preventContinuation: true })];
    await settles();
    expect([beside(), over]).toStrictEqual([[{ missed: 7 }], [{ held: 0 }, { held: 0 }]]);
  });

  it('waits until all there is has come, and that is let in: its agent hears it with that step', async () => {
    comes = ['message', 'message'];
    const end = ends();
    await settles(90);
    expect([end.held, await happens('session.receive', message(7))]).toStrictEqual([undefined, 'the rest']);
    await settles(40);
    expect([end.held, await happens('session.receive', message(8))]).toStrictEqual([undefined, 'the rest']);
    await settles(40);
    expect([end.held === undefined, beside()]).toStrictEqual([false, [{ hears: true }, { came: 7 }, { hears: true }, { came: 8 }, { hears: true }]]);
    // It is over, and what is late would come behind the last words.
    expect(await happens('session.receive', message(9))).toStrictEqual(KEPT_OUT);
  });

  it('waits until words of Gripterm itself stand in the queue, and for nothing more after that', async () => {
    comes = ['words', 'words'];
    const end = ends();
    orders({ order: 7, submit: { text: 'Gripterm, not the person: x' } });
    await settles(80);
    expect([did, end.held]).toStrictEqual([[{ text: 'Gripterm, not the person: x', wait: false }], undefined]);
    await settles(60);
    expect([end.held === undefined, beside()]).toStrictEqual([false, [{ hears: true }, { since: { order: 7, isDelivered: true } }]]);
  });

  it.each<[string, Readonly<Record<string, unknown>>, readonly unknown[]]>([['are kept back after it', {}, [{ missed: 7 }]], ['that answer the person go in at any moment', { isAnyway: true }, [{ since: { order: 7, isDelivered: true } }]]])('words of Gripterm itself %s', async (_what, more, said) => {
    orders({ order: 7, submit: { text: 'x', ...more } });
    await settles(100);
    expect([did.length, beside()]).toStrictEqual([more.isAnyway === true ? 1 : 0, said]);
  });

  it('waits no longer than three seconds in all for what does not come, and not at all when the person has stopped the agent', async () => {
    comes = ['message', 'message', 'message'];
    const end = ends();
    await settles(2500);
    await happens('session.receive', message(7));
    await settles(400);
    // However slowly Gripterm answers, this is all that is left of them.
    expect([end.held, within]).toStrictEqual([undefined, [2000, 480]]);
    await settles(200);
    expect(end.held).toBeDefined();
    const stop = new AbortController();
    const stopped = ends(stop.signal);
    await settles(100);
    stop.abort();
    await settles();
    expect([stopped.held, ends(AbortSignal.abort())]).toStrictEqual([100, { held: undefined }]);
    await settles();
    expect(beside().length).toBe(4);
  });

  it('of a helper is none of its own, and nobody waits when the door is not well', async () => {
    expect([await happens('classic.PostToolBatch', { agent_id: 'a1' }), beside()]).toStrictEqual(['the rest', []]);
    vi.spyOn(engine.http, 'fetch').mockRejectedValue(new Error('nobody is there'));
    const end = ends();
    await settles();
    expect(end.held).toBe(0);
  });
});
