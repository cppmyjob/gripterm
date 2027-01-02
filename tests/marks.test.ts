import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, QUESTION, type RealAgent, answerFor, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** Whom the list says that they need the person, with real agents and without a word of the person about it. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-marks-')));
const at = (way: string): string => path.join(root, way);
/** One of each kind, and one in front that nobody has asked anything. */
const [FRONT, BESIDE, OTHER] = ['front', 'beside', 'other'];
const BOTH = [[CLAUDE.title, CLAUDE, BESIDE], [CODEX.title, CODEX, OTHER]] as const;
const PLACES: Readonly<Record<string, number>> = { [FRONT]: 1, [BESIDE]: 2, [OTHER]: 3 };

let agents: Agents;
let window: OpenedWindow;
const open = async (): Promise<void> => {
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1366, height: 700 });
};
beforeAll(async () => {
  mkdirSync(at('work'));
  agents = await realAgents(root, [at('work')], { tui: 'fullscreen' });
  await open();
  for (const [name, { title }] of [[FRONT, CLAUDE], [BESIDE, CLAUDE], [OTHER, CODEX]] as const) await window.newTerminal({ name, agent: title });
  for (const name of [FRONT, BESIDE, OTHER]) await vi.waitUntil(async () => await window.kind(name) === 'idle', SOON);
});
afterAll(async () => {
  await window.close();
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const inFront = async (): Promise<string> => await window.page.locator('g-terminal-head h1').innerText();
const goTo = async (name: string): Promise<void> => { await window.page.keyboard.press(`Alt+${PLACES[name]}`); await vi.waitUntil(async () => await inFront() === name, SOON); };
const says = async (name: string, word: string, words: string | null): Promise<void> => { await expect.poll(async () => await window.says(name), SOON).toStrictEqual({ word, words }); };
const title = async (): Promise<string> => await window.page.title();
/** Writes to one of them and goes back to the one in front. */
async function orders(agent: RealAgent, name: string, order: 'answer' | 'ask' | 'fail' | 'wonder'): Promise<void> {
  await goTo(name);
  await handsOf(window, agent, name).write(`order:${order} for:${name} please`);
  await goTo(FRONT);
}

describe.each(BOTH)('%s', (_title, agent, name) => {
  it('asks in plain words: the list says so with the question, and counts it. Looking at it is no answer, and a command for its program neither', async () => {
    await orders(agent, name, 'wonder');
    await says(name, 'asks you', QUESTION);
    expect([await title(), await window.page.locator('header .waiting').innerText()]).toStrictEqual(['(1) Gripterm', expect.stringContaining('1 waits for you')]);
    await goTo(name);
    const person = handsOf(window, agent, name);
    await person.write('/status');
    // The window of its program may take its time to open, and an Escape before that closes nothing.
    await expect.poll(async () => await window.screen(), SOON).toMatch(/esc (?:to )?close|Session:/iu);
    await window.page.keyboard.press('Escape');
    await expect.poll(async () => await window.screen(), SOON).not.toMatch(/esc (?:to )?close/iu);
    await expect.poll(async () => await window.kind(name), SOON).toBe('idle');
    await person.write('/compact');
    await window.page.waitForTimeout(4000);
    await goTo(FRONT);
    await says(name, 'asks you', QUESTION);
    await window.page.reload();
    await says(name, 'asks you', QUESTION);
  });

  it('the answer takes that away. Its own answer nobody has seen until somebody comes to it, and then nothing has to be moved', async () => {
    await orders(agent, name, 'answer');
    await says(name, 'not seen yet', answerFor(name));
    expect(await title()).toBe('Gripterm');
    await goTo(name);
    await says(name, 'free', null);
  });

  it('waits for a permission, and what it asks stands below. After a No there is nothing to come for', async () => {
    await orders(agent, name, 'ask');
    await expect.poll(async () => await window.says(name), SOON).toStrictEqual({ word: 'waits for you', words: expect.stringMatching(agent === CLAUDE ? /^Do you want to create file-\d+\.txt\?$/u : /^git init made$/u) as string });
    await goTo(name);
    await handsOf(window, agent, name).refuse();
    await goTo(FRONT);
    await says(name, 'free', null);
  });

  it('has got nowhere because its service has refused, and the list says so in its words. It may have tried for half a minute', async () => {
    await orders(agent, name, 'fail');
    await expect.poll(async () => await window.says(name), { timeout: 60_000 }).toStrictEqual({ word: 'not seen yet', words: expect.stringContaining('The service does not like this.') as string });
    await goTo(name);
    await says(name, 'free', null);
    await goTo(FRONT);
  });

  it('was stopped by the person, who was there', async () => {
    await goTo(name);
    const person = handsOf(window, agent, name);
    await person.say('think');
    await expect.poll(async () => await window.kind(name), SOON).toBe('working');
    await window.page.waitForTimeout(800);
    await person.interrupt();
    await goTo(FRONT);
    await says(name, 'free', null);
  });

  it('is asked nothing more by a person who says so', async () => {
    await orders(agent, name, 'wonder');
    await says(name, 'asks you', QUESTION);
    await goTo(name);
    await window.page.locator('g-terminal-list .offer', { hasText: 'No answer needed' }).click();
    await says(name, 'free', null);
    await window.page.keyboard.type('and more');
    await expect.poll(async () => await window.screen(), SOON).toContain('and more');
    await window.page.keyboard.press('Control+u');
  });
});

describe('the evening and the morning after', () => {
  it('one key leads round: to those who ask, back, to what nobody has seen, back', async () => {
    await orders(CLAUDE, BESIDE, 'wonder');
    await orders(CODEX, OTHER, 'answer');
    await says(BESIDE, 'asks you', QUESTION);
    await says(OTHER, 'not seen yet', answerFor(OTHER));
    const led: string[] = [];
    for (let press = 0; press < 4; press += 1) {
      await window.page.keyboard.press('Alt+j');
      await window.page.waitForTimeout(300);
      led.push(await inFront());
    }
    expect(led).toStrictEqual([BESIDE, FRONT, OTHER, FRONT]);
    await window.page.keyboard.press('Alt+1');
  });

  it('who has asked is known the next time, before any agent is there, and so is where the person was. No word of the agents is on the disk', async () => {
    await orders(CODEX, OTHER, 'wonder');
    await says(OTHER, 'asks you', QUESTION);
    await goTo(BESIDE);
    for (const time of ['the first', 'the second']) {
      await window.close();
      await window.end();
      await open();
      expect([time, await inFront(), await window.says(BESIDE), await window.says(OTHER), await title()]).toStrictEqual([time, BESIDE, { word: 'asked you earlier', words: null }, { word: 'asked you earlier', words: null }, '(2) Gripterm']);
      await expect.poll(async () => await window.kind(OTHER), SOON).toBe('idle');
    }
    for (const file of ['desk.json', 'settings.json', 'log.txt']) expect(readFileSync(at(`data/${file}`), 'utf8')).not.toMatch(/third of a second|This is the answer/u);
    await orders(CODEX, OTHER, 'answer');
    await says(OTHER, 'not seen yet', answerFor(OTHER));
  });
});
