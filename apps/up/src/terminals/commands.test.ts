import type { News, Seen } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Commands } from './commands';

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

const ENTER = '\r';
const state = (kind: 'idle' | 'working'): News => ({ kind: 'state', state: { kind } });
/** An agent whose screen the test draws: what stands in the line, the last words of the person in the conversation, and the commands it has thrown away. */
function agent(): { readonly screen: { line: string | null; sent: string | null; refused: string[] }; readonly did: string[]; readonly commands: Commands; readonly wait: (ms?: number) => Promise<void> } {
  const screen: ReturnType<typeof agent>['screen'] = { line: '', sent: null, refused: [] };
  const did: string[] = [];
  let typed: string | null = null;
  /** What was in the line stands in the conversation, unless the test says what does. */
  const look = async (): Promise<Seen> => {
    const { line, sent, refused } = screen;
    if ((line ?? '') !== '') typed = line;
    return await Promise.resolve({ rows: [line ?? 'hidden', sent ?? (line === '' ? typed : null) ?? 'nothing', ...refused], written: [], cursor: null });
  };
  const commands = new Commands({
    agent: { sends: [ENTER, '\t'], line: ({ rows: [line = ''] }) => (line === 'hidden' ? null : line), sent: ({ rows: [, sent = ''] }) => (sent === 'nothing' ? null : sent), refuses: ({ rows: [, , ...refused] }) => refused },
    look, gave: (command, isFirst) => { did.push(`${command}${isFirst ? ', first' : ''}`); }, learn: ({ words }) => { did.push(`unknown: ${words}`); },
  });
  return { screen, did, commands, wait: async (ms = 4000) => { commands.moved(); await vi.advanceTimersByTimeAsync(ms); commands.moved(); } };
}
/** The person writes this and presses Enter. Then it is gone from the line, and stands in the conversation. So long nobody waits for anything else there. */
const NOTHING_ELSE_MS = 3300;
async function types({ screen, commands, wait }: ReturnType<typeof agent>, text: string, whole = text, ms = NOTHING_ELSE_MS): Promise<void> {
  screen.line = text;
  commands.typed(ENTER);
  await wait(20);
  Object.assign(screen, { line: '', sent: whole });
  await wait(ms);
}

describe('a command', () => {
  it('has reached an agent at rest when that begins to work, and nothing but its name is told', async () => {
    const one = agent();
    await types(one, '/review-code SHOP-1');
    expect(one.did).toStrictEqual([]);
    one.commands.hear(state('working'));
    one.commands.hear(state('working'));
    one.commands.hear(state('idle'));
    one.commands.hear(state('working'));
    expect(one.did).toStrictEqual(['/review-code']);
  });

  it('of an agent at work is told as soon as it has left the line, also after six seconds', async () => {
    const one = agent();
    one.commands.hear(state('working'));
    one.screen.line = '$review-code';
    one.commands.typed(ENTER);
    await one.wait(6000);
    expect(one.did).toStrictEqual([]);
    // For a moment the line is hidden, or empty.
    for (const line of [null, '', '$review-code', '']) { one.screen.line = line; await one.wait(50); }
    expect(one.did).toStrictEqual([]);
    await one.wait(100);
    expect(one.did).toStrictEqual(['$review-code']);
  });

  it('that was chosen from a list is known as a whole from the conversation, also when the one before was the same', async () => {
    const one = agent();
    one.commands.hear(state('working'));
    one.screen.sent = '/review-plan';
    await types(one, '/rev', '/review-code');
    await types(one, '/review-c', '/review-code');
    // Older words stand there still.
    one.screen.sent = 'thank you';
    await types(one, '/plan', 'thank you');
    expect(one.did).toStrictEqual(['/review-code', '/review-code', '/plan']);
  });

  it('that was chosen from a list may be seen as a whole only after its agent has begun to work on it. Until then nobody is told a part of it', async () => {
    const one = agent();
    const BEFORE = '$think-first SHOP-1';
    one.screen.sent = BEFORE;
    await types(one, '$think', BEFORE, 300);
    one.commands.hear(state('working'));
    await one.wait(500);
    expect(one.did).toStrictEqual([]);
    // What is drawn for one moment alone is no word of theirs.
    one.screen.sent = '/older';
    await one.wait(50);
    one.screen.sent = '$think-again';
    await one.wait(150);
    expect(one.did).toStrictEqual(['$think-again']);
  });

  it('is not given by plain words, by a key that only completes it, and when the person has changed the line since. What they write on does not matter', async () => {
    const one = agent();
    one.commands.hear(state('working'));
    await types(one, 'look at /review-code');
    one.screen.line = '$review-p';
    one.commands.typed('\t');
    await one.wait(100);
    one.screen.line = '$review-plan';
    await one.wait(30_000);
    one.screen.line = '/plan';
    one.commands.typed(ENTER);
    one.commands.typed('\u001B');
    one.screen.line = '';
    await one.wait();
    expect(one.did).toStrictEqual([]);
    one.screen.line = '/test';
    one.commands.typed(ENTER);
    await one.wait(20);
    for (const sign of ['a', 'n', 'd']) one.commands.typed(sign);
    one.screen.line = 'an';
    await one.wait();
    expect(one.did).toStrictEqual(['/test']);
  });

  it('that its program does not know is not given, also when a turn begins by itself then. Whoever has sent it from elsewhere hears that', async () => {
    const [typed, sent] = [agent(), agent()];
    await types(typed, '/nothing');
    sent.commands.sends('/nothing at all', false);
    for (const one of [typed, sent]) {
      one.screen.refused = ['/nothing'];
      await one.wait();
      one.commands.hear(state('working'));
    }
    expect([typed.did, sent.did]).toStrictEqual([[], ['unknown: /nothing at all']]);
  });

  it('is known to be thrown away also when its agent has looked for a moment as if it worked on it. After three seconds it does work, and whatever stands there then is not of that', async () => {
    const [refused, later] = [agent(), agent()];
    for (const [one, lasts] of [[refused, 100], [later, 4000]] as const) {
      one.commands.sends('/nothing', false);
      await one.wait(400);
      one.commands.hear(state('working'));
      await one.wait(lasts);
      one.screen.refused = ['/nothing'];
      await one.wait(300);
    }
    expect([refused.did, later.did]).toStrictEqual([['/nothing', 'unknown: /nothing'], ['/nothing']]);
  });

  it('is known to be thrown away also when that is drawn just while the screen is looked at', async () => {
    const one = agent();
    one.commands.sends('/nothing', false);
    await vi.advanceTimersByTimeAsync(0);
    one.commands.moved();
    // The look of this moment is under way.
    vi.advanceTimersByTime(100);
    one.commands.moved();
    await vi.advanceTimersByTimeAsync(0);
    one.screen.refused = ['/nothing'];
    await vi.advanceTimersByTimeAsync(200);
    expect(one.did).toStrictEqual(['unknown: /nothing']);
  });

  it('is given also when its agent is slow to begin. What begins after half a minute has begun by itself', async () => {
    const [slow, other] = [agent(), agent()];
    for (const one of [slow, other]) await types(one, '/plan');
    for (const one of [slow, other]) {
      await one.wait(20_000);
      one.commands.hear(state('working'));
    }
    expect([slow.did, other.did]).toStrictEqual([['/plan'], []]);
  });

  it('may stand at the beginning, however long it takes until the agent is there; and nothing is heard of a program that is gone', async () => {
    const [one, sent, gone] = [agent(), agent(), agent()];
    await one.commands.starts('/plan the coupons');
    await one.wait(600_000);
    sent.commands.sends('/plan', true);
    await sent.wait();
    gone.commands.hear(state('working'));
    gone.screen.line = '/plan';
    gone.commands.typed(ENTER);
    gone.commands.stop();
    gone.screen.line = '';
    await gone.wait();
    for (const each of [one, sent]) each.commands.hear(state('working'));
    expect([one.did, sent.did, gone.did]).toStrictEqual([['/plan, first'], ['/plan, first'], []]);
  });
});
