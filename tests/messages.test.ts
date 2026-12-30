import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Talk } from './models/anthropic.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, type Call, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const [QUESTION, REPLY] = ['Which base do I take?', 'Take the "small" one.'];

/** A model that reads whenever Gripterm says that somebody has written, and does the rest once, one thing after the other. */
function model(first: readonly (Call | string)[], then: readonly (Call | string)[]): (talk: Talk) => Call | string {
  let [step, reads] = [0, 0];
  return ({ whole }) => {
    if ([...whole.matchAll(/written to you\. Call read_messages/gu)].length > reads) { reads += 1; return { tool: 'read_messages', input: {} }; }
    const next = (reads === 0 ? first : [...first, ...then])[step] ?? 'There is nothing more to do.';
    // In its first question an agent may not know the tools yet, and then it comes once more.
    if (typeof next === 'string' || whole.includes(next.tool)) step += 1;
    return next;
  };
}

/** The first one opens a terminal that is to close by itself, and answers what the new one asks. */
function script(kind: string, folder: () => string): (talk: Talk) => Call | string | null {
  const opener = model([
    { tool: 'open_terminal', input: { agent: kind, folder: folder(), name: 'the test', first_words: 'test SHOP-102', wait_for: ['passed', 'failed'], when_done: 'close' } }, 'It is under way.',
  ], [{ tool: 'send_message', input: { to: 't2', text: REPLY } }, 'I have told it.']);
  const tester = model([{ tool: 'send_message', input: { text: QUESTION } }, 'I wait for the reply.'], [{ tool: 'answer', input: { word: 'passed' } }, 'It is tested.']);
  return (talk) => (talk.begins.includes('send SHOP-102 to testing') ? opener(talk) : talk.begins.includes('test SHOP-102') ? tester(talk) : null);
}

describe.each([[CLAUDE.title, CODEX.title, CLAUDE, 'codex'], [CODEX.title, CLAUDE.title, CODEX, 'claude-code']] as const)('%s and %s', (_first, _second, opener, kind) => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-writes-')));
  const at = (way: string): string => path.join(root, way);
  let agents: Agents;
  let window: OpenedWindow;
  beforeAll(async () => {
    for (const folder of ['shop', 'tests']) mkdirSync(at(folder), { recursive: true });
    agents = await realAgents(root, [at('shop'), at('tests')], {}, { does: script(kind, () => at('tests')) });
    window = await OpenedWindow.open({ data: at('data'), folder: at('shop'), env: agents.env });
  });
  afterAll(async () => {
    await window.end();
    agents.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  });

  it('write to each other without a word of the person, and the terminal of the second one closes by itself when it has answered', async () => {
    await window.newTerminal({ name: 'SHOP-102', agent: opener.title });
    await expect.poll(async () => await window.kind('SHOP-102'), SOON).toBe('idle');
    await handsOf(window, opener, 'SHOP-102').write('send SHOP-102 to testing');
    await expect.poll(async () => await window.kind('SHOP-102'), SOON).toBe('waiting');
    await window.page.waitForTimeout(700);
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['SHOP-102', 'the test']);
    await expect.poll(async () => await window.kind('SHOP-102'), SOON).not.toBe('waiting');
    // Neither to write nor to read needs a yes, so nobody waits for the person any more.
    const waited: string[] = [];
    await expect.poll(async () => {
      for (const name of await window.names()) if (await window.kind(name).catch(() => null) === 'waiting') waited.push(name);
      return (await window.screen()).replaceAll(/\s+/gu, ' ');
    }, { timeout: 80_000 }).toContain('terminal t2 answered: passed');
    expect(waited).toStrictEqual([]);
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['SHOP-102']);
    expect(await window.page.locator('g-leaving-one').innerText()).toContain('the test is closed');
    // Each has read the words of the other one as the result of a tool. In a line stood only that there are some.
    const heard = agents.heard();
    expect([QUESTION, REPLY].map((words) => heard.some((said) => said.includes('These are the words of other agents') && said.replaceAll('\\', '').includes(words)))).toStrictEqual([true, true]);
    const log = readFileSync(at('data/log.txt'), 'utf8');
    expect(['terminal 1 opened terminal 2', 'terminal 2 wrote to terminal 1', 'terminal 1 wrote to terminal 2', 'terminal 2: closed by itself'].filter((line) => !log.includes(line))).toStrictEqual([]);
    expect(/base|small|passed|SHOP/u.test(log)).toBe(false);
  });
});
