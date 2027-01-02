import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Talk } from './models/anthropic.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, type Call, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);
/** A person reads a question before they answer. */
const NEXT_QUESTION_MS = 1500;

/** What one question to a model was asked with. */
interface Asked { readonly begins: string; readonly model: string; readonly effort: string | null }
/** Both programs name these two in the question itself, each in its own way. */
function askedIn({ begins, whole }: Talk): Asked {
  const { model, output_config: claude, reasoning } = JSON.parse(whole) as { readonly model: string; readonly output_config?: { readonly effort?: string }; readonly reasoning?: { readonly effort?: string } };
  return { begins, model, effort: claude?.effort ?? reasoning?.effort ?? null };
}

/** A model of each that the person chooses, one that the agent names, and how both are written in the question. */
const OF_CLAUDE = { changes: ['/model sonnet', 'Enter'], changedAsks: { model: 'claude-sonnet-5-6', effort: 'low' }, changedTitle: 'Sonnet, low', chosen: 'Haiku', effort: 'low', asks: 'claude-haiku-5-5', named: 'sonnet', namedTitle: 'Sonnet', namedAsks: 'claude-sonnet-5-6' };
const OF_CODEX = { changes: ['/model', '1', '2'], changedAsks: { model: 'gpt-5.5', effort: 'medium' }, changedTitle: 'GPT-5.5, medium', chosen: 'GPT-5.4-Mini', effort: 'high', asks: 'gpt-5.4-mini', named: 'gpt-5.5', namedTitle: 'GPT-5.5', namedAsks: 'gpt-5.5' };

describe.each([[CLAUDE.title, CLAUDE, 'claude-code', OF_CLAUDE], [CODEX.title, CODEX, 'codex', OF_CODEX]] as const)('%s', (_title, agent, kind, models) => {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-models-')));
  const at = (way: string): string => path.join(root, way);
  const asked: Asked[] = [];
  const opens = (name: string, more: object = {}): Call => ({ tool: 'open_terminal', input: { agent: kind, folder: at('shop'), name, first_words: `order:answer for:${name}`, ...more } });
  /** One word of the person after the other: a terminal with nothing named, one with a model that is not there, and one with another. */
  const does = (talk: Talk): Call | string | null => {
    asked.push(askedIn(talk));
    if (!talk.begins.includes('SHOP-104')) return null;
    const orders = [...talk.whole.matchAll(/open the (same|strange|other|later)/gu)];
    const [, order] = orders.at(-1) ?? [];
    const calls = [...talk.whole.matchAll(/for:(?:same|strange|other|later)/gu)].length;
    if (calls >= new Set(orders.map(([, one]) => one)).size) return 'It is done.';
    return { same: opens('same'), later: opens('later'), strange: opens('strange', { model: 'no-such-model' }), other: opens('other', { model: models.named.toUpperCase(), reasoning_effort: 'medium' }) }[order ?? ''] ?? 'It is done.';
  };
  let agents: Agents;
  let window: OpenedWindow;
  const open = async (): Promise<void> => { window = await OpenedWindow.open({ data: at('data'), folder: at('shop'), env: agents.env }); };
  beforeAll(async () => {
    mkdirSync(at('shop'));
    agents = await realAgents(root, [at('shop')], {}, { does });
    await open();
  });
  afterAll(async () => {
    await window.end();
    agents.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  });

  /** What the agent has read last about the terminal of that name. One of the two programs hands it on as a text inside of a text. */
  const read = (words: string): string => agents.heard().map((said) => said.replaceAll('\\', '')).findLast((said) => said.includes(words)) ?? 'nothing';
  const last = (words: string): Pick<Asked, 'effort' | 'model'> | null => { const found = asked.findLast(({ begins }) => begins.includes(words)); return found === undefined ? null : { model: found.model, effort: found.effort }; };
  const works = { model: models.asks, effort: models.effort };

  const first = async (): Promise<void> => {
    await window.page.locator('g-terminal-list li .row').first().click();
    await expect.poll(async () => await window.kind('SHOP-104'), SOON).toBe('idle');
  };
  /** One more word of the person to the first one, and their yes to the terminal it opens then. */
  const order = async (words: string): Promise<void> => {
    await first();
    await handsOf(window, agent, 'one').write(words);
    await expect.poll(async () => await window.kind('SHOP-104'), SOON).toBe('waiting');
    await window.page.waitForTimeout(NEXT_QUESTION_MS);
    await window.page.keyboard.press('Enter');
    await expect.poll(async () => await window.kind('SHOP-104'), SOON).toBe('idle');
  };

  it('works with the model and the effort that were chosen in the form, and goes on with them when the window is opened the next time', async () => {
    const form = window.page.locator('g-new-terminal');
    await form.locator('[name=name]').fill('SHOP-104');
    await form.getByLabel(agent.title, { exact: true }).click();
    await form.locator('[name=model]').selectOption({ label: models.chosen });
    await form.locator('[name=effort]').selectOption(models.effort);
    await form.getByRole('button', { name: 'Start' }).click();
    await expect.poll(async () => await window.kind('SHOP-104').catch(() => null), SOON).toBe('idle');
    await handsOf(window, agent, 'one').write('SHOP-104: look at the prices');
    await expect.poll(() => last('SHOP-104'), SOON).toStrictEqual(works);
    await expect.poll(async () => await window.kind('SHOP-104'), SOON).toBe('idle');
    expect([await window.page.locator('g-terminal-list .works').innerText(), await window.page.locator('g-terminal-head .agent').innerText()]).toStrictEqual([`${models.chosen}, ${models.effort}`, `${agent.title}, ${models.chosen}, ${models.effort}`]);

    await window.close();
    asked.length = 0;
    await open();
    await expect.poll(async () => await window.kind('SHOP-104').catch(() => null), SOON).toBe('idle');
    await handsOf(window, agent, 'one').write('and now at the mails');
    await expect.poll(() => last('SHOP-104'), SOON).toStrictEqual(works);
  });

  it('opens another one with the model it works with itself, or with the one it names. When there is none of that name it hears which there are', async () => {
    await order('open the same');
    await expect.poll(() => last('for:same'), SOON).toStrictEqual(works);
    await expect.poll(() => read('"same"'), SOON).toContain(`It works with ${models.chosen}, ${models.effort}.`);
    await order('open the strange');
    await expect.poll(() => read('no-such-model'), SOON).toContain(models.named);
    await order('open the other');
    await expect.poll(() => last('for:other'), SOON).toStrictEqual({ model: models.namedAsks, effort: 'medium' });
    await expect.poll(() => read('"other"'), SOON).toContain(`It works with ${models.namedTitle}, medium.`);
    expect(await window.names()).toStrictEqual(['SHOP-104', 'same', 'other']);
  });

  it('goes on with what the person has changed there: so does the one it opens next, and so does this one the next time', async () => {
    await first();
    const [command = '', ...keys] = models.changes;
    await handsOf(window, agent, 'one').write(command);
    for (const key of keys) {
      await window.page.waitForTimeout(NEXT_QUESTION_MS);
      await window.page.keyboard.press(key);
    }
    // Before it has said so it may lose what somebody writes.
    await expect.poll(async () => await window.screen(), SOON).toMatch(/Set model to|Model changed to/u);
    await window.page.waitForTimeout(NEXT_QUESTION_MS);
    await order('open the later');
    await expect.poll(() => last('for:later'), SOON).toStrictEqual(models.changedAsks);
    await expect.poll(() => read('"later"'), SOON).toContain(`It works with ${models.changedTitle}.`);

    await window.close();
    asked.length = 0;
    await open();
    await expect.poll(async () => await window.kind('SHOP-104').catch(() => null), SOON).toBe('idle');
    await first();
    await handsOf(window, agent, 'one').write('and now at the mails');
    await expect.poll(() => last('SHOP-104'), SOON).toStrictEqual(models.changedAsks);
  });
});
