import type { Remark } from '@gripterm/core';
import { at, textFile } from './files';
import { appears, isText } from './files-page';
import { find, page, press, program } from './open-page';

/** A document somebody has something to say about. */
export const PLAN: readonly string[] = ['# Coupons', '', 'The price comes from the browser.', 'The server asks the price again.', '', '- later', '- **much** later', ''];
export const FILE = at('plan.md');
export const about = (id: number, line: number, quote: string, words: string): Remark => ({ id, from: line, to: line, lines: [PLAN[line - 1] ?? ''], quote, skips: 0, words });

/** Opens it. Who has the list of files has it in there. */
export async function openPlan(lines = PLAN): Promise<void> {
  await press('plan.md');
  await isText(textFile(FILE, lines.join('\n')));
  await appears('g-document [data-line], .cm-content');
}

/** The program says what is noted in files. */
export async function noted(...remarks: readonly Remark[]): Promise<void> {
  program.say({ kind: 'remarks', files: remarks.length === 0 ? [] : [{ path: FILE, remarks }] });
  await page.whenStable();
}

/** What is asked a moment later is done by then, and the page has drawn it. */
export async function settled(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve); });
  await page.whenStable();
}

/** Marks these words in the document, or from the first to the last of them, and lets go of the mouse. */
export async function mark(first: string, last = first): Promise<void> {
  const document = find('g-document');
  const nodes: Text[] = [];
  const texts = globalThis.document.createTreeWalker(document, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) nodes.push(texts.currentNode as Text);
  const [from, to] = [nodes.find(({ data }) => data.includes(first)), nodes.findLast(({ data }) => data.includes(last))];
  document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  document.focus();
  globalThis.document.getSelection()?.setBaseAndExtent(from ?? document, from?.data.indexOf(first) ?? 0, to ?? document, (to?.data.indexOf(last) ?? -last.length) + last.length);
  document.dispatchEvent(new Event('pointerup', { bubbles: true }));
  // The browser for tests says only a moment later that something else is marked.
  await settled();
  await settled();
}

/** Writes into the box beside the place. */
export async function say(words: string): Promise<void> {
  const field = find('g-remark-box textarea') as HTMLTextAreaElement;
  field.value = words;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await page.whenStable();
}
