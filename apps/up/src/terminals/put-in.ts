/** The line where one writes to an agent, for somebody who looks at it first. */
interface Line {
  /** What stands in it; null when it is not on the screen. */
  readonly look: () => Promise<string | null>;
  readonly paste: (text: string) => void;
  readonly enter: () => void;
}

const EVERY_MS = 50;
/** Ten times what the slowest agent took. */
const WITHIN_MS = 3000;
/** Of a long text a small terminal may show no more than the end. */
const ENOUGH = 40;

const plain = (words: string): string => words.replaceAll(/\s/gu, '');

/** An agent breaks a text into rows as it likes, so only the signs are compared. */
export function shows(line: string | null, text: string): boolean {
  const [seen, wanted] = [plain(line ?? ''), plain(text)];
  return wanted.endsWith(seen) && seen.length >= Math.min(ENOUGH, wanted.length);
}

async function comesTo({ look }: Line, is: (line: string | null) => boolean): Promise<boolean> {
  for (const began = Date.now(); Date.now() - began < WITHIN_MS;) {
    if (is(await look())) return true;
    await new Promise((resolve) => { setTimeout(resolve, EVERY_MS); });
  }
  return false;
}

/**
 * Puts a text into the line of an agent, and sends it only when it is seen there. A question
 * that has come up meanwhile has taken its place, and nothing answers that. Tells why not.
 */
export async function putIn(line: Line, text: string, send: boolean): Promise<string | null> {
  const before = await line.look();
  if (before === null) return 'The agent shows no line to write in now. Have a look at its terminal.';
  if (!send) {
    line.paste(before === '' ? text : ` ${text}`);
    return null;
  }
  if (before !== '') return 'Something is begun in the line of the agent already. Send it or take it away in its terminal.';
  line.paste(text);
  if (!await comesTo(line, (now) => shows(now, text))) return 'Your words are not seen in the line of the agent, so they were not sent. Have a look at its terminal.';
  line.enter();
  return await comesTo(line, (now) => now === null || now === '') ? null : 'Your words stand in the line of the agent and have not left it. Have a look at its terminal.';
}
