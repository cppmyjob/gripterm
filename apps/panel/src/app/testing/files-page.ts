import { type Settings, USUAL_SETTINGS } from '@gripterm/core';
import type { RecentFile, Subject, TextFile, Told } from '@gripterm/protocol';
import { folder } from './files';
import { find, page, press, program, root } from './open-page';

const TRIES = 200;
const PAUSE_MS = 5;

/** What is written there, piece by piece, without what is only for the eye. */
export const wordsIn = (place: Element): string => [place, ...place.querySelectorAll(':not([aria-hidden=true])')].flatMap((one) => [...one.childNodes]).filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim() ?? '').filter((part) => part !== '').join(' ');
export const text = (selector: string): string => wordsIn(find(selector));

export async function click(selector: string, says = ''): Promise<void> {
  find(selector, says).click();
  await page.whenStable();
}

/** Waits for what comes a little later: a library, or the answer to an answer. */
export async function appears(selector: string, says = ''): Promise<HTMLElement> {
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const found = [...root().querySelectorAll<HTMLElement>(selector)].find((one) => one.textContent.includes(says));
    if (found !== undefined) return found;
    await new Promise((resolve) => { setTimeout(resolve, PAUSE_MS); });
    await page.whenStable();
  }
  return find(selector, says);
}

/** The program answers, and the page has drawn what it has heard. */
export async function tell<Kind extends Subject>(kind: Kind, answer: Omit<Told<Kind>, 'kind'> | string): Promise<void> {
  program.tell(kind, answer);
  await new Promise((resolve) => { setTimeout(resolve); });
  await page.whenStable();
}
export const isText = async (file: TextFile): Promise<void> => { await tell('file', { isThere: true, file, picture: null }); };
export const work = async (all: readonly RecentFile[] = [], over: Partial<Told<'work'>> = {}): Promise<void> => { await tell('work', { folders: [folder()], recent: all, again: null, ...over }); };

export async function shown(open = true, width = USUAL_SETTINGS.files.width, markdown: Settings['markdown'] = 'text'): Promise<void> {
  program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, files: { open, width }, markdown } });
  await page.whenStable();
}

/** Opens the panel with these files in it. */
export async function withFiles(...all: readonly RecentFile[]): Promise<void> {
  await shown();
  await work(all);
}

/** The same for a person who likes to read Markdown. */
export async function toRead(...all: readonly RecentFile[]): Promise<void> {
  await withFiles(...all);
  await shown(true, USUAL_SETTINGS.files.width, 'read');
}

/** Opens a file of the list in the editor. */
export async function opened(name: string, file: TextFile, before: string | null = null): Promise<void> {
  await press(name);
  await isText(file);
  await tell('before', { text: before });
  await appears('.cm-content');
}
