import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, answerFor, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** Everything that has a meaning of its own on the way: rows, tabs, quotes, names of variables, other letters, a beginning like that of an option. */
const WORDS = '--check the plan of "SHOP-101", 100 %PATH%:\n\t- \u0446\u0435\u043D\u0430 & \'price\' ^ $HOME \\\n- order:answer for:one';

describe.each([[CLAUDE.title, CLAUDE], [CODEX.title, CODEX]] as const)('%s begins with the first words', (_title, agent) => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), `gripterm-words-${agent.title.slice(0, 5)}-`)));
  const at = (way: string): string => path.join(root, way);
  let agents: Agents;
  let window: OpenedWindow;
  beforeAll(async () => {
    for (const folder of ['shop', 'strange']) mkdirSync(at(folder));
    agents = await realAgents(root, [at('shop')]);
    window = await OpenedWindow.open({ data: at('data'), folder: at('shop'), env: agents.env });
  });
  afterAll(async () => {
    await window.end();
    agents.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  });

  const kind = async (): Promise<string | null> => await window.page.locator('g-terminal-list li button[aria-current=true]').getAttribute('data-state');
  async function open(words: string, folder: string, name = ''): Promise<void> {
    if (!await window.page.locator('g-new-terminal').isVisible()) await window.page.keyboard.press('Alt+n');
    const form = window.page.locator('g-new-terminal');
    await form.getByLabel(agent.title, { exact: true }).check();
    await form.locator('[name=folder]').fill(at(folder));
    await form.locator('[name=name]').fill(name);
    await form.locator('[name=words]').fill(words);
    await form.locator('[name=words]').press('Enter');
    await form.waitFor({ state: 'detached', ...SOON });
  }

  it('to the letter, and nobody has to press a key', async () => {
    await open(WORDS, 'shop');
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('one'));
    await expect.poll(kind, SOON).toBe('idle');
    expect(agents.heard().filter((said) => said.includes('SHOP-101')).map((said) => said.includes(WORDS))).toStrictEqual([true]);
    expect(await window.page.locator('header .unsent').count()).toBe(0);
  });

  it('behind the question whether it may work in the folder, and with the next start when the answer was No', async () => {
    await open('order:answer for:two', 'strange', 'two');
    await expect.poll(kind, SOON).toBe('waiting');
    expect(agents.heard().some((said) => said.includes('for:two'))).toBe(false);
    await window.page.keyboard.press('Escape');
    await expect.poll(kind, SOON).toBe('stopped');
    // There is nothing to go on with, and Enter would close it.
    expect(await window.page.locator('g-stopped-bar button').allInnerTexts()).toStrictEqual(['Close', 'Ask again']);
    await window.page.getByRole('button', { name: 'Ask again' }).click();
    await expect.poll(kind, SOON).toBe('waiting');
    await window.page.waitForTimeout(700);
    // The first answer of Claude Code is No.
    if (agent === CLAUDE) await window.page.keyboard.press('ArrowDown');
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('two'));
    expect(agents.heard().filter((said) => said.includes('for:two'))).toHaveLength(1);
  });
});
