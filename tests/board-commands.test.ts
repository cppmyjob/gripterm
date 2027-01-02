import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, handsOf, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** The command of a stage in a terminal takes its card there: both real agents, and models that answer after two seconds. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-commands-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;

/** Both agents know these, each in its own way. */
function knows(name: string): void {
  mkdirSync(at('work/.claude/commands'), { recursive: true });
  writeFileSync(at(`work/.claude/commands/${name}.md`), `These are the words of ${name}.\n`);
  mkdirSync(at(`work/.agents/skills/${name}`), { recursive: true });
  writeFileSync(at(`work/.agents/skills/${name}/SKILL.md`), `---\nname: ${name}\ndescription: What ${name} does\n---\nThese are the words of ${name}.\n`);
}

beforeAll(async () => {
  for (const name of ['think-first', 'review-code']) knows(name);
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [{ name: 'two', at: 'shop/demo', is: 'running' }]);
  const shop = JSON.parse(readFileSync(at('data/workflows/shop.json'), 'utf8')) as { stages: { name: string; say?: string }[] };
  for (const stage of shop.stages) stage.say = { Plan: '/think-first', Review: '/review-code' }[stage.name] ?? '';
  writeFileSync(at('data/workflows/shop.json'), JSON.stringify(shop));
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  board = new BoardHands(window);
  await vi.waitUntil(async () => await window.kind('two') === 'idle', SOON);
  await window.newTerminal({ name: 'one', agent: 'Claude Code' });
  await vi.waitUntil(async () => await window.kind('one') === 'idle', SOON);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

/** At which stage each of the two stands, as the list says it. */
const stages = async (): Promise<readonly string[]> => await window.page.evaluate("[...document.querySelectorAll('g-terminal-list li')].map((row) => row.querySelector('.name').textContent + ': ' + (row.querySelector('.at em')?.textContent ?? '-'))");

describe.each([{ agent: CLAUDE, name: 'one', other: 'two: Demo', sign: '/', enters: 1 }, { agent: CODEX, name: 'two', other: 'one: Review', sign: '$', enters: 2 }])('a command in the terminal of $agent.title', ({ agent, name, other, sign, enters }) => {
  const stands = async (stage: string): Promise<void> => { await expect.poll(async () => await stages(), SOON).toStrictEqual(expect.arrayContaining([other, `${name}: ${stage}`])); };
  const rests = async (): Promise<void> => { await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON); };
  const goesThere = async (): Promise<void> => { await window.page.locator('g-terminal-list .name').getByText(name, { exact: true }).click(); };
  const note = async (): Promise<readonly string[]> => await window.page.locator('.note span').allInnerTexts();

  it('takes its card to that stage, from nowhere too, and is said with a way back', async () => {
    await goesThere();
    await handsOf(window, agent, name).write(`${sign}review-code SHOP-1`);
    await stands('Review');
    expect(await note()).toStrictEqual([`${name} is at \u201CReview\u201D: you have told its agent ${sign}review-code`]);
    await rests();
  });

  it('may be chosen from the list of its program', async () => {
    await window.page.keyboard.type(`${sign}think-f`, { delay: 45 });
    await vi.waitUntil(async () => (await window.screen()).includes('think-first'), SOON);
    // As fast as a hand presses twice, and nobody looks whether the first press has been drawn. Both in the same moment were too fast for Codex on a slow Mac.
    for (let press = 0; press < enters; press += 1) { await window.page.keyboard.press('Enter'); await new Promise((resolve) => { setTimeout(resolve, 150); }); }
    await stands('Plan');
    expect(await note()).toStrictEqual([`${name} is at \u201CPlan\u201D: you have told its agent ${sign}think-first`]);
    await rests();
  });

  it('counts as soon as it is sent while the agent works, and from the history too', async () => {
    const hands = handsOf(window, agent, name);
    const goesOn = agents.holds();
    await hands.write(`order:answer for:${name} message:1`);
    await vi.waitUntil(async () => await window.kind(name) === 'working', SOON);
    await hands.write(`${sign}review-code SHOP-2`);
    await stands('Review');
    expect(await window.kind(name)).toBe('working');
    // The key takes back only what stands below the terminal, and that is not for long.
    await window.page.keyboard.press('Alt+z');
    await stands('Plan');
    goesOn();
    await rests();
    await expect.poll(async () => agents.heard().at(-1), SOON).toContain('SHOP-2');
    await rests();
    await window.page.keyboard.press('ArrowUp');
    await vi.waitUntil(async () => (await window.screen()).includes(`${sign}review-code SHOP-2`), SOON);
    await new Promise((resolve) => { setTimeout(resolve, 600); });
    await window.page.keyboard.press('Enter');
    await stands('Review');
    await rests();
  });
});

it('the board shows both where they are, and offers no words that were said', async () => {
  await window.page.keyboard.press('Alt+a');
  await vi.waitUntil(async () => await board.isOpen(), SOON);
  expect([await board.cells(), await window.page.locator('g-board g-offer').count()]).toStrictEqual([['shop/review: 1 2'], 0]);
});
