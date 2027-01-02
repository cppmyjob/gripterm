import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Talk } from './models/anthropic.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, BOTH, CLAUDE, type Call, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** What each model does next, one thing after the other: it calls a tool of Gripterm, says something, or follows the order in what it hears. */
const FOLLOWS = 'the order in these words';
/** It looks for files. What is none of our tools becomes that. */
const LOOKS: Call = { tool: 'look', input: {} };
/** It goes on looking for files until the other one has written to it. */
const LOOKS_AROUND = 'it has all the time in the world';
let isWritten = (): boolean => false;
const todo: Record<'shop' | 'tests', (Call | string)[]> = { shop: [], tests: [] };
function nextOf(mine: (Call | string)[], whole: string): Call | string | null {
  const [next = 'There is nothing to do.'] = mine;
  if (next === LOOKS_AROUND) { if (isWritten()) mine.shift(); return LOOKS; }
  // In its first question an agent may not know the tools of Gripterm yet, and then it comes once more.
  if (typeof next === 'string' || next.tool === BOTH || whole.includes(next.tool)) mine.shift();
  return next === FOLLOWS ? null : next;
}
const does = ({ begins, whole }: Talk): Call | string | null => {
  if (begins.includes('send SHOP-102 to testing')) return nextOf(todo.shop, whole);
  return begins.includes('test SHOP-102') ? nextOf(todo.tests, whole) : null;
};
const writes = (text: string, to?: string): Call => ({ tool: 'send_message', input: { text, ...(to === undefined ? {} : { to }) } });

describe('two agents whose programs bring messages themselves', () => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-brought-')));
  const at = (way: string): string => path.join(root, way);
  let agents: Agents;
  let window: OpenedWindow;
  let settings = '';
  const settingsNow = (): string => readFileSync(at('claude/settings.json'), 'utf8');
  const log = (): string => readFileSync(at('data/log.txt'), 'utf8');
  /** As the model hears it from the program of its agent, and how often. */
  const heard = (words: string): number => agents.heard().filter((said) => said.includes('from-plugin="gripterm"') && said.replaceAll('\\', '').includes(words)).length;
  const line = async (name: string): Promise<string> => await window.page.locator('g-terminal-list li', { hasText: name }).first().innerText();
  /** What others say stands in the rows too, and moves them. So it is looked whether that was the right one. */
  const goTo = async (name: string): Promise<void> => {
    await expect.poll(async () => {
      await window.page.locator('g-terminal-list .row', { hasText: name }).first().click();
      return await window.page.locator('g-terminal-head').innerText();
    }, SOON).toContain(name);
  };

  beforeAll(async () => {
    for (const folder of ['shop/.claude', 'tests/.claude', 'free']) mkdirSync(at(folder), { recursive: true });
    // The person lets their agents do everything without a question, but for these two folders.
    for (const folder of ['shop', 'tests']) writeFileSync(at(`${folder}/.claude/settings.json`), JSON.stringify({ permissions: { defaultMode: 'default' } }));
    agents = await realAgents(root, [at('shop'), at('tests'), at('free')], { permissions: { defaultMode: 'bypassPermissions' }, skipDangerousModePermissionPrompt: true }, { does });
    settings = settingsNow();
    window = await OpenedWindow.open({ data: at('data'), folder: at('shop'), env: agents.env });
  });
  afterAll(async () => {
    await window.end();
    agents.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  });

  it('hear each other at once: one at rest begins with it, and one at work in the middle of its turn. What the person has begun to write stays', async () => {
    todo.shop = [{ tool: 'open_terminal', input: { agent: 'claude-code', folder: at('tests'), name: 'the test', first_words: 'test SHOP-102', wait_for: ['passed', 'failed'] } }, 'It is under way.'];
    await window.newTerminal({ name: 'SHOP-102', agent: CLAUDE.title });
    await expect.poll(async () => await window.kind('SHOP-102'), SOON).toBe('idle');
    await handsOf(window, CLAUDE, 'SHOP-102').write('send SHOP-102 to testing');
    await expect.poll(async () => await window.kind('SHOP-102'), SOON).toBe('waiting');
    await window.page.waitForTimeout(700);
    const goesOn = agents.holds(/test SHOP-102/u);
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['SHOP-102', 'the test']);
    await expect.poll(async () => await window.kind('SHOP-102'), SOON).toBe('idle');
    for (const number of [1, 2]) await expect.poll(log, SOON).toContain(`terminal ${number}: its own program brings messages`);
    await window.page.keyboard.type('half a word', { delay: 45 });
    await expect.poll(async () => await window.screen(), SOON).toContain('half a word');
    isWritten = () => log().includes('terminal 1 wrote to terminal 2');
    todo.tests = [writes('Which base do I take?'), LOOKS_AROUND, { tool: 'answer', input: { word: 'passed' } }, 'It is tested.'];
    todo.shop = [writes('Take the "small" one.', 't2'), 'I have told it.'];
    goesOn();
    await expect.poll(() => [heard('Which base do I take?'), heard('Take the "small" one.')], SOON).toStrictEqual([1, 1]);
    expect(agents.heard().find((words) => words.includes('Take the') && words.includes('small'))).toContain('while you were working');
    // What it has answered is said by Gripterm, and comes by the same way.
    await expect.poll(() => agents.heard().filter((words) => words.includes('terminal t2 answered: passed')).length, SOON).toBe(1);
    await expect.poll(async () => await line('the test'), SOON).toContain('It is tested.');
    expect(await window.screen()).toContain('half a word');
    expect([log().match(/wrote to terminal/gu)?.length, /did not come through|are typed/u.test(log()), settingsNow()]).toStrictEqual([2, false, settings]);
  });

  it('hear nothing in the middle of a question of its program, and nothing when the person has stopped it, before they have said something themselves', async () => {
    const [shop, tests] = [handsOf(window, CLAUDE, 'SHOP-102'), handsOf(window, CLAUDE, 'the test')];
    await expect.poll(async () => await window.kind('the test'), SOON).toBe('idle');
    await goTo('the test');
    todo.tests = [FOLLOWS, 'I have written it.'];
    await tests.say('ask');
    await expect.poll(async () => await window.kind('the test'), SOON).toBe('waiting');
    await goTo('SHOP-102');
    todo.shop = [writes('Look at the log too', 't2'), 'I have told it.'];
    await shop.write('tell it to look at the log');
    await expect.poll(log, SOON).toMatch(/(?:terminal 1 wrote to terminal 2[\s\S]*){2}/u);
    await window.page.waitForTimeout(3000);
    expect([heard('Look at the log too'), await window.kind('the test')]).toStrictEqual([0, 'waiting']);
    await goTo('the test');
    await tests.allow();
    await expect.poll(() => heard('Look at the log too'), SOON).toBe(1);

    // Stopped, it would begin at once with whatever it is told, also with what comes in the same moment.
    await expect.poll(async () => await window.kind('the test'), SOON).toBe('idle');
    await goTo('SHOP-102');
    todo.shop = [writes('And at the clock', 't2'), 'I have told it.'];
    const writesNow = agents.holds(/send SHOP-102/u);
    await shop.write('tell it to look at the clock');
    await goTo('the test');
    todo.tests = [FOLLOWS];
    await tests.say('think');
    await expect.poll(async () => await window.kind('the test'), SOON).toBe('working');
    await tests.interrupt();
    writesNow();
    await expect.poll(async () => await line('the test'), SOON).toContain('1 message waits for your next word');
    await window.page.waitForTimeout(3000);
    expect(heard('And at the clock')).toBe(0);
    todo.tests = ['I go on.', 'I look at the clock.'];
    await tests.write('go on');
    await expect.poll(() => heard('And at the clock'), SOON).toBe(1);
    await expect.poll(async () => await window.screen(), SOON).toContain('I look at the clock.');
    expect(/did not come through|are typed/u.test(log())).toBe(false);
  });

  it('hear nothing with their last words: a question in them stays the last thing the person sees there, and the message comes after their answer', async () => {
    const [shop, tests] = [handsOf(window, CLAUDE, 'SHOP-102'), handsOf(window, CLAUDE, 'the test')];
    for (const name of ['SHOP-102', 'the test']) await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
    await goTo('the test');
    todo.tests = ['Shall I merge it now?'];
    const saysIt = agents.holds(/test SHOP-102/u);
    await tests.write('what is left');
    await expect.poll(async () => await window.kind('the test'), SOON).toBe('working');
    await goTo('SHOP-102');
    todo.shop = [writes('There is a third one', 't2'), 'I have told it.'];
    await shop.write('tell it of the third one');
    await expect.poll(async () => await line('the test'), SOON).toContain('1 message on its way');
    await window.page.waitForTimeout(1500);
    saysIt();
    await expect.poll(async () => await line('the test'), SOON).toMatch(/asks you[\s\S]*Shall I merge it now\?[\s\S]*1 message waits for your next word/u);
    await window.page.waitForTimeout(3000);
    expect([heard('There is a third one'), await window.kind('the test')]).toStrictEqual([0, 'idle']);
    await goTo('the test');
    todo.tests = ['I merge it.', 'I look at the third one.'];
    await tests.write('yes');
    await expect.poll(() => heard('There is a third one'), SOON).toBe(1);
    await expect.poll(async () => await window.screen(), SOON).toContain('I look at the third one.');
    expect(/did not come through|are typed/u.test(log())).toBe(false);
  });

  it('hear nothing after a No of the person to one of several tools, also when it was there before they were asked. What they say next comes first', async () => {
    const [shop, tests] = [handsOf(window, CLAUDE, 'SHOP-102'), handsOf(window, CLAUDE, 'the test')];
    for (const name of ['SHOP-102', 'the test']) await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
    await goTo('the test');
    todo.tests = [{ tool: BOTH, input: {} }];
    const doesIt = agents.holds(/test SHOP-102/u);
    await tests.write('look and then write it down');
    await expect.poll(async () => await window.kind('the test'), SOON).toBe('working');
    await goTo('SHOP-102');
    todo.shop = [writes('There is a fourth one', 't2'), 'I have told it.'];
    await shop.write('tell it of the fourth one');
    await expect.poll(async () => await line('the test'), SOON).toContain('1 message on its way');
    doesIt();
    await expect.poll(async () => await window.kind('the test'), SOON).toBe('waiting');
    await goTo('the test');
    await tests.refuse();
    await expect.poll(async () => await line('the test'), SOON).toContain('1 message waits for your next word');
    await window.page.waitForTimeout(3000);
    expect([heard('There is a fourth one'), await window.kind('the test')]).toStrictEqual([0, 'idle']);
    todo.tests = ['I leave it.', 'I look at the fourth one.'];
    await tests.write('leave it');
    await expect.poll(() => heard('There is a fourth one'), SOON).toBe(1);
    await expect.poll(async () => await window.screen(), SOON).toContain('I look at the fourth one.');
    expect(/did not come through|are typed/u.test(log())).toBe(false);
  });

  it('are asked about it where one of the two does everything without a question: its program lets a message of the other one in only when the person says so', async () => {
    const shop = handsOf(window, CLAUDE, 'SHOP-102');
    await goTo('SHOP-102');
    await expect.poll(async () => await window.kind('SHOP-102'), SOON).toBe('idle');
    todo.shop = [{ tool: 'open_terminal', input: { agent: 'claude-code', folder: at('free'), name: 'the free one', first_words: 'test SHOP-102 as you like' } }, 'It is open.'];
    todo.tests = ['I am here.'];
    await shop.write('open one that is free');
    await expect.poll(async () => await window.kind('SHOP-102'), SOON).toBe('waiting');
    await window.page.waitForTimeout(700);
    await window.page.keyboard.press('Enter');
    for (const name of ['SHOP-102', 'the free one']) await expect.poll(async () => await window.kind(name).catch(() => null), SOON).toBe('idle');
    await expect.poll(log, SOON).toContain('terminal 3: its own program brings messages');
    todo.shop = [writes('Look at the door', 't3'), 'I have told it.'];
    await shop.write('tell the free one to look at the door');
    await expect.poll(async () => await window.kind('the free one'), SOON).toBe('waiting');
    await expect.poll(async () => await line('the free one'), SOON).toMatch(/waits for you[\s\S]*Held message from another session\s+SHOP-102 has written: Look at the door/u);
    expect(heard('Look at the door')).toBe(0);
    await goTo('the free one');
    todo.tests = ['I look at the door.'];
    for (const key of ['ArrowDown', 'Enter']) { await window.page.waitForTimeout(700); await window.page.keyboard.press(key); }
    await expect.poll(() => heard('Look at the door'), SOON).toBe(1);
    await expect.poll(async () => await window.kind('the free one'), SOON).toBe('idle');
  });
});
