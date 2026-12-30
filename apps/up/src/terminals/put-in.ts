/** The line where one writes to an agent, for somebody who looks at it first. */
interface Line {
  /** What stands in it; null when it is not on the screen. */
  readonly look: () => Promise<string | null>;
  readonly paste: (text: string) => void;
  readonly enter: () => void;
}

const EVERY_MS = 50;
/** One that has the computer for itself takes a third of a second. Beside ten others at work it took more than three. */
const WITHIN_MS = 10_000;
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

/** Sends it only when it is seen there. A question that has come up meanwhile has taken its place, and nothing answers that. */
async function sendIn(line: Line, before: string, text: string): Promise<string | null> {
  if (before !== '') return 'Something is begun in the line of the agent already. Send it or take it away in its terminal.';
  line.paste(text);
  if (!await comesTo(line, (now) => shows(now, text))) return 'Your words are not seen in the line of the agent, so they were not sent. Have a look at its terminal.';
  line.enter();
  return await comesTo(line, (now) => now === null || now === '') ? null : 'Your words stand in the line of the agent and have not left it. Have a look at its terminal.';
}

/** What came of a text: why it is not there, and whether it was seen. The next one waits for that. */
interface Put {
  readonly refused: string | null;
  readonly isSeen?: Promise<boolean>;
}

async function putIn(line: Line, text: string, send: boolean): Promise<Put> {
  const before = await line.look();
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
