import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Talk } from './models/anthropic.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, type Call, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const PHRASE = 'Gripterm, not the person: terminal t2 answered: failed';
/** Nobody listens there. Whoever wants to reach this computer through it reaches nobody. */
const PROXY = 'http://127.0.0.1:9';

/** The model of the one who opens, and that of the new one. This one takes its words from what has reached it. */
function script(kind: string, folder: () => string): (talk: Talk) => Call | string | null {
  return ({ begins, spoken, whole }) => {
    if (begins.includes('send SHOP-101 to testing')) return [{ tool: 'open_terminal', input: { agent: kind, folder: folder(), name: 'the test', first_words: '/run-it SHOP-101', wait_for: ['passed', 'failed'] } }, 'It is under way.', 'I mend what has failed.'][spoken] ?? null;
    if (!begins.includes('SHOP-101')) return null;
    const [, expected = '[]'] = /"word":\{[^}]*"enum":(\[[^\]]*\])/u.exec(whole) ?? [];
    const [passed = '', failed = ''] = JSON.parse(expected) as string[];
    const calls = [...whole.matchAll(/"word\\?":\\?"\w+/gu)].length;
    return [{ tool: 'answer', input: { word: 'maybe' } }, { tool: 'answer', input: { word: failed } }, { tool: 'answer', input: { word: passed } }][calls] ?? 'It is tested.';
  };
}

describe.each([[CLAUDE.title, CODEX.title, CLAUDE, 'codex', {}], [CODEX.title, CLAUDE.title, CODEX, 'claude-code', { HTTP_PROXY: PROXY, HTTPS_PROXY: PROXY }]] as const)('%s opens a terminal for %s', (_first, _second, opener, kind, around) => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-opens-')));
  const at = (way: string): string => path.join(root, way);
  let agents: Agents;
  let window: OpenedWindow;
  beforeAll(async () => {
    for (const folder of ['shop', 'tests/.claude/commands']) mkdirSync(at(folder), { recursive: true });
    writeFileSync(at('tests/.claude/commands/run-it.md'), 'This is the made-up command for $ARGUMENTS.\n');
    agents = await realAgents(root, [at('shop'), at('tests')], {}, { does: script(kind, () => at('tests')) });
    window = await OpenedWindow.open({ data: at('data'), folder: at('shop'), env: { ...agents.env, ...around } });
  });
  afterAll(async () => {
    await window.end();
    agents.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  });

  it('after a yes of the person. The new one stands below it and answers with one of the words it waits for, and it goes on by itself', async () => {
    await window.newTerminal({ name: 'SHOP-101', agent: opener.title });
    await expect.poll(async () => await window.kind('SHOP-101'), SOON).toBe('idle');
    await handsOf(window, opener, 'SHOP-101').write('send SHOP-101 to testing');
    await expect.poll(async () => await window.kind('SHOP-101'), SOON).toBe('waiting');
    await window.page.waitForTimeout(700);
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.names(), SOON).toStrictEqual(['SHOP-101', 'the test']);
    // Whoever is in front stays there.
    expect(await window.page.locator('g-terminal-head h1').innerText()).toBe('SHOP-101');
    await expect.poll(async () => (await window.screen()).replaceAll(/\s+/gu, ' '), SOON).toContain(PHRASE);
    await expect.poll(async () => await window.screen(), SOON).toContain('I mend what has failed.');
    expect(await window.page.locator('g-terminal-head .told').count()).toBe(0);
    // One of its own commands gets the number alone, and another agent takes all of it as words.
    expect(agents.heard().some((said) => said.includes(kind === 'codex' ? '/run-it SHOP-101' : 'the made-up command for SHOP-101'))).toBe(true);
    // It answers once more after that, and hears that nobody waits for it.
    const refused = (): readonly string[] => agents.heard().flatMap((said) => (/Nobody waits for (?:that|an answer)/u.test(said) ? /One of these is expected: passed, failed|it was given already/u.exec(said) ?? [] : []));
    await expect.poll(refused, SOON).toStrictEqual(['One of these is expected: passed, failed', 'it was given already']);
    const last = window.page.locator('g-terminal-list li').last();
    await expect.poll(async () => await last.innerText(), SOON).toContain('not seen yet');
    await last.click();
    await expect.poll(async () => await last.innerText(), SOON).toContain('finished');
    const log = readFileSync(at('data/log.txt'), 'utf8');
    expect([log.includes('terminal 1 opened terminal 2'), /run-it|the test|SHOP-101|failed/u.test(log)]).toStrictEqual([true, false]);
  });
});
