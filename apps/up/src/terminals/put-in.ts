import type { Agent, Seen } from '@gripterm/core';

/** The line where one writes to an agent, for somebody who looks at it first. */
interface Line {
  /** What stands in it; null when it is not on the screen. */
  readonly look: () => Promise<string | null>;
  readonly paste: (text: string) => void;
  readonly enter: () => void;
  /** Whether the agent has kept this back because it knows no such command, what makes a plain text of it, and whether it is one by now. Left out when it keeps nothing back. */
  readonly unknown?: { readonly isKept: (text: string) => Promise<boolean>; readonly asText: () => void; readonly isText: () => Promise<boolean> };
  /** All of this long text stands there, although only its length is seen. Left out by an agent that shows all of it. */
  readonly holds?: Agent['holds'];
}

/** The list may come from a newer program, with an agent that nobody knows here. */
const NOBODY: Pick<Agent, 'holds' | 'line' | 'unknown'> = { line: () => null };
/** The line of this agent, as it stands on its screen. */
export function lineOf(place: { readonly look: () => Promise<Seen>; readonly paste: (text: string) => void; readonly type: (keys: string) => void }, { line, unknown, holds } = NOBODY): Line {
  return {
    look: async () => line(await place.look()), paste: (text) => { place.paste(text); }, enter: () => { place.type('\r'); },
    ...(unknown === undefined ? {} : { unknown: { isKept: async (text) => unknown.isKeptBack(await place.look(), text), asText: () => { place.type(unknown.keys); }, isText: async () => unknown.isText(await place.look()) } }),
    ...(holds === undefined ? {} : { holds }),
  };
}

const EVERY_MS = 50;
/** One that has the computer for itself takes an eighth of a second. Beside many others at work it took more than six. */
const WITHIN_MS = 20_000;
/** A page takes one that reads it key by key seven seconds when the computer is free. */
const FOR_EACH_SIGN_MS = 5;
/** An agent that draws hides its line for a moment, and a slow computer made more than half a second of that. Only what is hidden for so long has given its place to a question. */
const HIDDEN_FOR_MS = 3000;
/** Of a long text a small terminal may show no more than the end. */
const ENOUGH = 40;

const plain = (words: string): string => words.replaceAll(/\s/gu, '');

/** An agent breaks a text into rows as it likes, so only the signs are compared. */
export function shows(line: string | null, text: string): boolean {
  const [seen, wanted] = [plain(line ?? ''), plain(text)];
  return wanted.endsWith(seen) && seen.length >= Math.min(ENOUGH, wanted.length);
}

const pause = async (ms: number): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, ms); }); };

/** What stands in the line, when the agent has done with drawing it. */
async function drawn({ look }: Line): Promise<string | null> {
  const began = Date.now();
  let now = await look();
  while (now === null && Date.now() - began < HIDDEN_FOR_MS) {
    await pause(EVERY_MS);
    now = await look();
  }
  return now;
}

/** What the first look finds out that finds anything; null when none of them does in all that time. */
async function seenIn<Found>(line: Line, finds: (now: string | null) => Promise<Found | null>, withinMs = WITHIN_MS): Promise<Found | null> {
  for (const began = Date.now(); Date.now() - began < withinMs;) {
    const found = await finds(await drawn(line));
    if (found !== null) return found;
    await pause(EVERY_MS);
  }
  return null;
}
const comesTo = async (line: Line, is: (now: string | null) => Promise<boolean> | boolean, withinMs = WITHIN_MS): Promise<boolean> => await seenIn(line, async (now) => (await is(now) ? true : null), withinMs) === true;

/** What is typed faster than that is taken for one piece, and Enter in it begins a new line. */
const BEFORE_ENTER_MS = 250;

/** Nothing stands there any more, or a question has taken its place. */
const isGone = (now: string | null): boolean => now === null || now === '';

/** What has become of a text after Enter; null when it stands there still. One look decides: the next one may fall into a moment when an agent draws, and then older words are taken for its line. */
const after = async (line: Line, text: string): Promise<'gone' | 'kept' | null> => await seenIn(line, async (now) => {
  if (isGone(now)) return 'gone';
  return await line.unknown?.isKept(text) === true ? 'kept' : null;
});

/** A command that the agent does not know goes to it once more, as a plain text. */
async function leaves(line: Line, text: string): Promise<boolean> {
  const [{ unknown }, became] = [line, await after(line, text)];
  if (became !== 'kept' || unknown === undefined) return became === 'gone';
  const isText = async (now: string | null): Promise<boolean> => shows(now, text) && await unknown.isText();
  unknown.asText();
  if (!await comesTo(line, isText)) return false;
  await pause(BEFORE_ENTER_MS);
  // A question may have taken its place in that moment, and Enter would be the answer.
  if (!await comesTo(line, isText)) return false;
  line.enter();
  return await comesTo(line, isGone);
}

/** Sends it only when it is seen there. A question that has come up meanwhile has taken its place, and nothing answers that. */
async function sendIn(line: Line, before: string, text: string): Promise<string | null> {
  if (before !== '') return 'Something is begun in the line of the agent already. Send it or take it away in its terminal.';
  const isThere = (now: string | null): boolean => shows(now, text) || (now !== null && line.holds?.(now, text) === true);
  line.paste(text);
  const isSeen = await comesTo(line, isThere, WITHIN_MS + text.length * FOR_EACH_SIGN_MS);
  // A page of them is taken apart for a moment longer than it takes to be seen.
  if (isSeen && text.includes('\n')) await pause(BEFORE_ENTER_MS);
  if (!isSeen || !isThere(await drawn(line))) return 'Your words are not seen in the line of the agent, so they were not sent. Have a look at its terminal.';
  line.enter();
  return await leaves(line, text) ? null : 'Your words stand in the line of the agent and have not left it. Have a look at its terminal.';
}

/** What came of a text: why it is not there, and whether it was seen. The next one waits for that. */
interface Put {
  readonly refused: string | null;
  readonly isSeen?: Promise<boolean>;
}

async function putIn(line: Line, text: string, send: boolean): Promise<Put> {
  const before = await drawn(line);
  if (before === null) return { refused: 'The agent shows no line to write in now. Have a look at its terminal.' };
  if (send) return { refused: await sendIn(line, before, text) };
  line.paste(before === '' ? text : ` ${text}`);
  return { refused: null, isSeen: comesTo(line, (now) => now !== before) };
}

/** Puts texts into the lines of agents. One may take two that come in one breath for one, so each waits until the one before it is seen. */
export class Lines {
  private readonly _last = new Map<string, Promise<unknown>>();

  /** `whose` tells one line from the others. Tells why not. */
  public async put(whose: string, line: Line, text: string, send: boolean): Promise<string | null> {
    const put = (this._last.get(whose) ?? Promise.resolve()).then(async () => await putIn(line, text, send));
    this._last.set(whose, put.then(async ({ isSeen }) => await isSeen, () => undefined));
    return (await put).refused;
  }
}
