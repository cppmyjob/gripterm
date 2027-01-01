import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, answerFor, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

describe.each([[CLAUDE.title, CLAUDE], [CODEX.title, CODEX]] as const)('the form offers the conversations %s has had in a folder', (_title, agent) => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), `gripterm-earlier-${agent.title.slice(0, 5)}-`)));
  const at = (way: string): string => path.join(root, way);
  let agents: Agents;
  let window: OpenedWindow;
  beforeAll(async () => {
    for (const folder of ['shop', 'other']) mkdirSync(at(folder));
    agents = await realAgents(root, [at('shop'), at('other')], {}, { title: () => 'Check the prices' });
    window = await OpenedWindow.open({ data: at('data'), folder: at('shop'), env: agents.env });
  });
  afterAll(async () => {
    await window.end();
    agents.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  });

  const names = async (): Promise<readonly string[]> => await window.names();
  const rests = async (): Promise<void> => { await expect.poll(async () => await window.page.locator('g-terminal-list li button[aria-current=true]').getAttribute('data-state'), SOON).toBe('idle'); };
  /** The rows of the form without how long ago they were. */
  const offered = async (): Promise<readonly string[]> => (await window.page.locator('g-conversations li .called').allInnerTexts()).map((words) => words.trim());
  async function openForm(): Promise<void> {
    await window.page.keyboard.press('Alt+n');
    await window.page.locator('g-new-terminal').waitFor(SOON);
    await window.page.locator('g-new-terminal').getByLabel(agent.title).check();
    await window.page.locator('[name=name]').focus();
  }
  /** Goes down to the row with these words and presses Enter. */
  async function goOnWith(words: string): Promise<void> {
    await expect.poll(offered, SOON).toContain(words);
    const steps = (await offered()).indexOf(words) + 1;
    for (let step = 0; step < steps; step += 1) await window.page.keyboard.press('ArrowDown');
    await window.page.keyboard.press('Enter');
    await window.page.locator('g-new-terminal').waitFor({ state: 'detached', ...SOON });
  }

  it('by its name and with the note of the person, and it goes on where it was, with both', async () => {
    await window.newTerminal({ name: '', agent: agent.title });
    await rests();
    const { write } = handsOf(window, agent, 'one');
    await write('order:answer for:one message:1');
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('one'));
    await rests();
    await write('/rename main talk');
    await expect.poll(names, SOON).toStrictEqual(['main talk']);
    await window.page.locator('g-terminal-head .note').click();
    await window.page.keyboard.type('waits for Ben');
    await window.page.keyboard.press('Enter');
    // Closed for good: the next one begins it anew. While it is still busy with its name the person would be asked first.
    await rests();
    await window.page.keyboard.press('Alt+x');
    await expect.poll(names, SOON).toStrictEqual([]);
    await window.page.locator('g-leaving-ones button').waitFor({ state: 'detached', timeout: 30_000 });
    await window.page.locator('g-new-terminal').getByLabel(agent.title).check();
    await window.page.locator('[name=name]').focus();
    await expect.poll(async () => await window.page.locator('g-conversations .noted').allInnerTexts(), SOON).toStrictEqual(['waits for Ben']);
    await goOnWith('main talk');
    await expect.poll(names, SOON).toStrictEqual(['main talk']);
    expect(await window.page.locator('g-terminal-list .note').allInnerTexts()).toStrictEqual(['waits for Ben']);
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('one'));
    await rests();
  });

  it('one that is in a terminal already leads there, also when it was closed a moment ago', async () => {
    await window.newTerminal({ name: 'two', agent: agent.title, folder: at('other') });
    await rests();
    await openForm();
    await window.page.locator('[name=folder]').fill(at('shop'));
    await window.page.locator('[name=name]').focus();
    await expect.poll(async () => await window.page.locator('g-conversations time.open').count(), SOON).toBe(1);
    await goOnWith('main talk');
    expect([await names(), await window.page.locator('g-terminal-head h1').innerText()]).toStrictEqual([['main talk', 'two'], 'main talk']);
    await window.page.keyboard.press('Alt+x');
    await expect.poll(names, SOON).toStrictEqual(['two']);
    await openForm();
    await window.page.locator('[name=folder]').fill(at('shop'));
    await window.page.locator('[name=name]').focus();
    await goOnWith('main talk');
    await expect.poll(names, SOON).toStrictEqual(['main talk', 'two']);
    await expect.poll(async () => await window.kind('main talk'), SOON).toBe('idle');
  });

  it('files nobody can read are in nobody\'s way: the form opens at once and starts a new one', async () => {
    const files = agent === CLAUDE ? 'claude/projects' : 'codex/sessions';
    for (const name of readdirSync(at(files), { recursive: true }).map(String).filter((one) => one.endsWith('.jsonl'))) writeFileSync(at(`${files}/${name}`), 'broken {\n');
    await window.newTerminal({ name: 'three', agent: agent.title });
    await rests();
    expect(await names()).toStrictEqual(['main talk', 'two', 'three']);
  });
});
