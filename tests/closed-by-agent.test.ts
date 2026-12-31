import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Talk } from './models/anthropic.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, type Call, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** The first one opens a terminal whose agent works for ever, and closes it with the next word of the person. */
function script(kind: string, folder: () => string): (talk: Talk) => Call | string | null {
  const steps: readonly (Call | string)[] = [
    { tool: 'open_terminal', input: { agent: kind, folder: folder(), name: 'the long test', first_words: 'order:think for:test' } }, 'It is under way.',
    { tool: 'close_terminal', input: { terminal: 't2', how: 'now' } }, 'I have closed it.',
  ];
  let step = 0;
  return ({ begins, whole }) => {
    if (!begins.includes('SHOP-103')) return null;
    const next = steps[step] ?? 'There is nothing more to do.';
    if (typeof next === 'string' || whole.includes(next.tool)) step += 1;
    return next;
  };
}

describe.each([[CLAUDE.title, CLAUDE, 'codex'], [CODEX.title, CODEX, 'claude-code']] as const)('%s', (_title, opener, kind) => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-closes-')));
  const at = (way: string): string => path.join(root, way);
  let agents: Agents;
  let window: OpenedWindow;
  beforeAll(async () => {
    mkdirSync(at('shop'));
    agents = await realAgents(root, [at('shop')], {}, { does: script(kind, () => at('shop')) });
    window = await OpenedWindow.open({ data: at('data'), folder: at('shop'), env: agents.env });
  });
  afterAll(async () => {
    await window.end();
    agents.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  });

  it('closes the terminal it has opened in the middle of its work, and nobody is asked for that', async () => {
    const hands = handsOf(window, opener, 'SHOP-103');
    await window.newTerminal({ name: 'SHOP-103', agent: opener.title });
    await expect.poll(async () => await window.kind('SHOP-103'), SOON).toBe('idle');
    await hands.write('SHOP-103: open the long test');
    await expect.poll(async () => await window.kind('SHOP-103'), SOON).toBe('waiting');
    await window.page.waitForTimeout(700);
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.kind('the long test').catch(() => null), SOON).toBe('working');
    await expect.poll(async () => await window.kind('SHOP-103'), SOON).toBe('idle');

    await hands.write('close it again');
    const waited: unknown[] = [];
    await expect.poll(async () => { waited.push(await window.kind('SHOP-103')); return await window.names(); }, SOON).toStrictEqual(['SHOP-103']);
    expect(waited).not.toContain('waiting');
    expect((await window.page.locator('g-leaving-one').innerText()).replaceAll(/\s+/gu, ' ').trim()).toBe('the long test is closed by SHOP-103');
    await expect.poll(async () => (await window.screen()).includes('I have closed it.'), SOON).toBe(true);
    expect(agents.heard().some((said) => said.includes('t2 was in the middle of something and is stopped.'))).toBe(true);
    expect(readFileSync(at('data/log.txt'), 'utf8')).toContain('terminal 1 closes terminal 2');
  });
});
