import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { hears } from './hearing.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, handsOf, realAgents } from './real-agents.ts';
import { BoardHands, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** What the person sends from a card while its agent works: both real agents, and models that answer after two seconds. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-waiting-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;

beforeAll(async () => {
  mkdirSync(at('work'));
  // The names that the cards have, and the workflow they stand in.
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, [{ name: 'two', at: 'shop/demo', is: 'running' }]);
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 900 });
  board = new BoardHands(window);
  await vi.waitUntil(async () => await window.kind('two') === 'idle', SOON);
  await window.newTerminal({ name: 'one', agent: 'Claude Code' });
  await vi.waitUntil(async () => await window.kind('one') === 'idle', SOON);
  await window.page.keyboard.press('Alt+a');
  await vi.waitUntil(async () => await board.isOpen(), SOON);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

describe.each([{ agent: CLAUDE, name: 'one', number: 2 }, { agent: CODEX, name: 'two', number: 1 }])('words for $agent.title while it works', ({ agent, name, number }) => {
  const offer = (): ReturnType<OpenedWindow['page']['locator']> => window.page.locator(`g-board [data-lane] [data-card="${number}"] g-offer`);
  /** The card goes to a stage that has words for its agent, and the person sends these instead. */
  const tells = async (stage: 'plan' | 'review', words: string): Promise<void> => {
    await board.carry(number, `shop/${stage}`);
    await expect.poll(async () => (await board.cells()).filter((cell) => cell.startsWith(`shop/${stage}: `) && cell.split(' ').includes(`${number}`)).length, SOON).toBe(1);
    await offer().locator('input').fill(words);
    await offer().locator('button.main').click();
  };
  const works = async (): Promise<void> => { await vi.waitUntil(async () => await window.kind(name) === 'working', SOON); };
  const rests = async (): Promise<void> => { await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON); };
  const says = async (words: string): Promise<void> => { await expect.poll(async () => await offer().locator('[role=status]').allInnerTexts(), SOON).toStrictEqual([words]); };
  /** A model hears this now, and does not answer before it is seen that its agent works: otherwise the rest before that turn could be taken for the one after it. */
  const isSaid = async (words: string, from: number, goesOn: () => void): Promise<void> => {
    await hears({ agents, window, name }, words, from);
    await works();
    goesOn();
    await rests();
  };

  it('go when its turn is over, once and as the person has changed them', async () => {
    const [goesOn, begun] = [agents.holds(), agents.heard().length];
    await tells('plan', `order:answer for:${name} message:1`);
    await works();
    // An agent may say that it works before it has asked its model. What is held later would hold this one too, and for ever.
    await hears({ agents, window, name }, 'message:1', begun);
    const before = agents.heard().length;
    await tells('review', 'Try it out');
    await says('It hears this when its turn is over.');
    await offer().locator('button', { hasText: 'Take it back' }).click();
    await expect.poll(async () => await offer().locator('button.main').allInnerTexts(), SOON).toStrictEqual(['Send']);
    await offer().locator('input').fill('Try it out with two coupons');
    await offer().locator('button.main').click();
    await says('It hears this when its turn is over.');
    const goesOnAgain = agents.holds();
    goesOn();
    await isSaid('Try it out with two coupons', before, goesOnAgain);
    await expect.poll(async () => await offer().allInnerTexts(), SOON).toStrictEqual([]);
    expect(agents.heard().slice(before).filter((one) => one.includes('Try it out'))).toHaveLength(1);
  });

  it('wait for the person when it has asked something meanwhile', async () => {
    const goesOn = agents.holds();
    await tells('plan', `order:wonder for:${name} message:2`);
    await works();
    const before = agents.heard().length;
    await tells('review', 'And now the texts');
    await says('It hears this when its turn is over.');
    goesOn();
    await says('It has asked something. Send this now?');
    expect(agents.heard().slice(before).some((one) => one.includes('And now the texts'))).toBe(false);
    const goesOnAgain = agents.holds();
    await offer().locator('button.main').click();
    await isSaid('And now the texts', before, goesOnAgain);
  });

  it('wait for the person too when they have stopped it, and go after the next thing they have said there', async () => {
    await tells('plan', `order:think for:${name} message:3`);
    await works();
    const before = agents.heard().length;
    await tells('review', 'And at last the pictures');
    await says('It hears this when its turn is over.');
    await board.pressOn(number);
    const hands = handsOf(window, agent, name);
    await hands.interrupt();
    await rests();
    const answers = agents.holds();
    await hands.write(`order:answer for:${name} message:4`);
    await works();
    await hears({ agents, window, name }, 'message:4', before);
    expect(agents.heard().slice(before).some((one) => one.includes('the pictures'))).toBe(false);
    const goesOn = agents.holds();
    answers();
    await window.page.keyboard.press('Alt+a');
    await isSaid('And at last the pictures', before, goesOn);
  });
});
