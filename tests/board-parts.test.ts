import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Talk } from './models/anthropic.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, type Call, handsOf, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** An agent lets others work at the stages of its own work, and its card goes after them. */
const ASKS = 'Which account is it for?';
/** How the conversations of the two others begin. */
const [REVIEW, TEST] = [/review(?:-code| of) SHOP-103/u, /try SHOP-103 out/u];

const calls = (whole: string, tool: string): number => [...whole.matchAll(/"type":"(?:function_call|tool_use)"[^{}]*?"name":"(?:mcp__gripterm__)?(\w+)"/gu)].filter(([, name]) => name === tool).length;
/**
 * A model that does one thing after the other, and reads first whenever Gripterm says that
 * somebody has written. How far it has come stands in the conversation: a question that was lost
 * on its way comes once more, and in its first one an agent may not know the tools yet.
 */
function model(all: readonly (Call | string)[]): (talk: Talk) => Call | string {
  return ({ whole, spoken }) => {
    const reads = calls(whole, 'read_messages');
    if ([...whole.matchAll(/written to you\. Call read_messages/gu)].length > reads) return { tool: 'read_messages', input: {} };
    return all[spoken - reads - calls(whole, 'Glob')] ?? 'There is nothing more to do.';
  };
}
/** The stage of the one it does not name: its first words begin with the command of that. Of the other one it does, and so it does with new work for both. */
function script(agent: string, folder: string): (talk: Talk) => Call | string | null {
  const opens = (name: string, words: string, stage: Readonly<Record<string, string>>): Call => ({ tool: 'open_terminal', input: { agent, folder, name, first_words: words, wait_for: ['passed', 'failed'], ...stage } });
  const again = (to: string, stage: string): Call => ({ tool: 'send_message', input: { to, text: 'Once more, please.', stage } });
  const passes = { tool: 'answer', input: { word: 'passed' } };
  const main = model([
    opens('the review', '/review-code SHOP-103', {}), opens('the test', 'try SHOP-103 out', { stage: 'Test' }), 'Both are under way.', 'The review is done.', 'Both are done.',
    again('t2', 'Review'), 'The review goes first.', again('t3', 'Test'), 'And now the test.', 'Both are done again.',
  ]);
  const [review, test] = [model([ASKS, passes, 'It is reviewed.', passes, 'It is reviewed again.']), model([ASKS, passes, 'It is tested.', passes, 'It is tested again.'])];
  return (talk) => {
    if (talk.begins.includes('send SHOP-103 out')) return main(talk);
    if (TEST.test(talk.begins)) return test(talk);
    return REVIEW.test(talk.begins) ? review(talk) : null;
  };
}

describe.each([[CLAUDE.title, CODEX.title, CLAUDE, 'claude-code', CODEX, 'codex'], [CODEX.title, CLAUDE.title, CODEX, 'codex', CLAUDE, 'claude-code']] as const)('%s lets %s work', (_first, _second, opener, own, other, kind) => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-parts-')));
  const at = (way: string): string => path.join(root, way);
  let agents: Agents;
  let window: OpenedWindow;
  let board: BoardHands;
  beforeAll(async () => {
    mkdirSync(at('work/.claude/commands'), { recursive: true });
    writeFileSync(at('work/.claude/commands/review-code.md'), 'This is the made-up review of $ARGUMENTS.\n');
    leaveOnDisk({ data: at('data'), folder: at('work'), agent: own }, [{ name: 'one', at: 'shop/code', is: 'running' }]);
    agents = await realAgents(root, [at('work')], {}, { does: script(kind, at('work')) });
    window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
    await window.page.setViewportSize({ width: 1536, height: 900 });
    board = new BoardHands(window);
    await vi.waitUntil(async () => await window.kind('one') === 'idle', SOON);
  });
  afterAll(async () => {
    await window.end();
    agents.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  });

  const press = async (key: string): Promise<void> => { await window.page.keyboard.press(key); };
  /** To the board, or back to the terminal. */
  const turns = async (isOpen: boolean): Promise<void> => { if (await board.isOpen() !== isOpen) await press('Alt+a'); await expect.poll(async () => await board.isOpen(), SOON).toBe(isOpen); };
  const inFront = async (): Promise<string> => await window.page.locator('g-terminal-head h1').innerText();
  const inCard = async (): Promise<readonly string[]> => await window.page.locator('g-board g-card g-part b').allInnerTexts();
  const apartAt = async (stage: string): Promise<readonly string[]> => await window.page.locator(`g-board [data-stage="${stage}"] g-part.alone b`).allInnerTexts();
  const moved = async (): Promise<string> => (await window.page.locator('g-board g-card .moved').innerText()).replaceAll(/\s+/gu, ' ');
  /** Everything about its card at once: where it stands, whose lines are in it, and whose stand at the other two stages. */
  const all = async (): Promise<readonly unknown[]> => [await board.cells(), await inCard(), await apartAt('review'), await apartAt('test')];
  /** The program of the agent asks whether it may open a terminal that begins with these words. Until it does it may still look as if it waited for the answer before. */
  const allows = async (words: string, names: readonly string[]): Promise<void> => {
    await expect.poll(async () => (await window.screen()).replaceAll(/\s+/gu, ' '), SOON).toContain(words);
    await expect.poll(async () => await window.kind('one'), SOON).toBe('waiting');
    await window.page.waitForTimeout(700);
    await press('Enter');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(names);
  };
  /** The person goes to whoever asks, and answers there. */
  const answers = async (name: string): Promise<void> => {
    await press('Alt+j');
    await expect.poll(inFront, SOON).toBe(name);
    await handsOf(window, other, name).write('It is for the shop. Go on.');
  };

  it('at two stages at once: their lines stand there, and its card stays as long as it works itself', async () => {
    await handsOf(window, opener, 'one').write('send SHOP-103 out');
    await allows('/review-code SHOP-103', ['one', 'the review']);
    await turns(true);
    await expect.poll(all, SOON).toStrictEqual([['shop/code: 1'], [], ['the review'], []]);
    await turns(false);
    await allows('try SHOP-103 out', ['one', 'the review', 'the test']);
    await turns(true);
    // It has come to rest, and the card stands where the earlier one of the two works.
    await expect.poll(all, SOON).toStrictEqual([['shop/review: 1'], ['the review'], [], ['the test']]);
    expect(await moved()).toBe('went after its agents Put back');
    // Once the person has seen what it has said last.
    await turns(false);
    await expect.poll(async () => (await window.says('one')).word, SOON).toBe('waits for its agents');
  });

  it('and goes on with the one that is still at work, when the person has answered the first. Alt+J leads to both', async () => {
    await expect.poll(async () => await window.page.title(), SOON).toBe('(2) Gripterm');
    await answers('the review');
    await turns(true);
    await expect.poll(all, SOON).toStrictEqual([['shop/test: 1'], ['the review', 'the test'], [], []]);
    await answers('the test');
    await expect.poll(async () => agents.heard().some((one) => one.includes('terminal t3 answered: passed')), SOON).toBe(true);
    await expect.poll(async () => await window.kind('one'), SOON).toBe('idle');
    await turns(true);
    expect([await all(), (await window.says('one')).word]).toStrictEqual([[['shop/test: 1'], ['the review', 'the test'], [], []], 'not seen yet']);
  });

  it('one after the other: the card goes back with new work, and on with the next. The person has the last word', async () => {
    await turns(false);
    await window.page.locator('g-terminal-list .name').getByText('one', { exact: true }).click();
    const [isReviewed, isTested] = [agents.holds(REVIEW), agents.holds(TEST)];
    await handsOf(window, opener, 'one').write('once more, one after the other');
    await turns(true);
    await expect.poll(async () => await board.cells(), SOON).toStrictEqual(['shop/review: 1']);
    isReviewed();
    await expect.poll(async () => await board.cells(), SOON).toStrictEqual(['shop/test: 1']);
    await window.page.locator('g-board g-card .moved button').click();
    await expect.poll(async () => await board.cells(), SOON).toStrictEqual(['shop/review: 1']);
    isTested();
    await expect.poll(async () => agents.heard().filter((one) => one.includes('terminal t3 answered: passed')).length, SOON).toBeGreaterThan(1);
    await expect.poll(async () => await window.kind('one'), SOON).toBe('idle');
    expect(await board.cells()).toStrictEqual(['shop/review: 1']);
  });

  it('the line of one that has nothing to do stands where the person puts it', async () => {
    await expect.poll(async () => [await board.cells(), await inCard()], SOON).toStrictEqual([['shop/review: 1'], ['the review', 'the test']]);
    await turns(false);
    await window.page.locator('g-terminal-list .name').getByText('the test', { exact: true }).click();
    await expect.poll(inFront, SOON).toBe('the test');
    await window.page.locator('g-stages nav button', { hasText: 'Test' }).click();
    await turns(true);
    await expect.poll(all, SOON).toStrictEqual([['shop/review: 1'], ['the review'], [], ['the test']]);
  });
});
