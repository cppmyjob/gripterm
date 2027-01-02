import { vi } from 'vitest';
import { SOON } from './patience.ts';
import type { Agents } from './real-agents.ts';
import type { OpenedWindow } from './window.ts';

/** As much of the end of a question to a model as tells which one it was. */
const ITS_END = 300;

/** Who listens, and where one looks when nobody has heard anything. */
interface Around {
  readonly agents: Agents;
  readonly window: OpenedWindow;
  /** The terminal of the agent that is to pass it on. */
  readonly name: string;
}

/** Everything that may tell why a model has not heard something, as a person would look for it. */
async function whatIsThere({ window, name }: Around): Promise<string> {
  const { page } = window;
  const asks = await page.locator('g-offer, g-wish').allInnerTexts();
  const says = await page.locator('[role=alert], [role=status]').allInnerTexts();
  const isOnBoard = await page.locator('g-board').count() > 0;
  if (isOnBoard) await page.keyboard.press('Alt+a');
  const list = await page.locator('g-terminal-list li').allInnerTexts();
  await page.locator('g-terminal-list .name').getByText(name, { exact: true }).click();
  const screen = await window.screen();
  // What comes after this begins where the person was.
  if (isOnBoard) await page.keyboard.press('Alt+a');
  return `The list: ${JSON.stringify(list)}. What is offered or asked: ${JSON.stringify(asks)}. It says: ${JSON.stringify(says)}. The terminal of ${name}:\n${screen}`;
}

/** Until a model has heard these words after so many questions. */
export async function hears(around: Around, words: string, from: number): Promise<void> {
  const since = (): readonly string[] => around.agents.heard().slice(from).map((one) => one.replaceAll('\\', ''));
  try {
    await vi.waitUntil(() => since().some((one) => one.includes(words)), SOON);
  } catch {
    const instead = JSON.stringify(since().map((one) => one.slice(-ITS_END)));
    throw new Error(`No model has heard "${words}", but ${instead}. ${await whatIsThere(around)}`);
  }
}
