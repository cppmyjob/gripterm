import { type Socket, connect, createServer } from 'node:net';
import { here } from '../system/here';

/** All that the first says to the second: that it is here, and whether its window stands before the person now. */
const HERE = 'here';
const SHOWN = 'shown';
const AGAIN_AFTER_MS = 100;

/** The second one wants to see the window. Answers whether it does, or nothing when there is none to be seen. */
type Asked = () => Promise<boolean> | undefined;

/** The only program that works on its folder. */
export interface TheOne {
  /** This program is on its way out. Whoever comes now waits until it has gone. */
  readonly goes: () => void;
  readonly leave: () => Promise<void>;
}

/** Whoever has gone, and one that has not come yet, answers with one of these. */
const NOBODY: ReadonlySet<string | undefined> = new Set(['ENOENT', 'ECONNREFUSED']);

/** Null when the place belongs to somebody already. */
async function take(folder: string, asked: Asked): Promise<TheOne | null> {
  const free = here.takePlace(folder);
  if (free === null) return null;
  let going = false;
  const waiting = new Set<Socket>();
  return await new Promise((resolve) => {
    const server = createServer((caller) => {
      const forget = (): void => { waiting.delete(caller); };
      waiting.add(caller);
      caller.once('close', forget).on('error', forget);
      if (going) return;
      void (async (): Promise<void> => { caller.end(await asked() === true ? SHOWN : HERE); })();
    });
    const leave = async (): Promise<void> => {
      await new Promise<void>((left) => {
        server.close(() => { left(); });
        for (const caller of waiting) caller.destroy();
      });
      free();
    };
    server.once('error', () => { free(); resolve(null); });
    server.listen(here.meetingPoint(folder), () => { resolve({ goes: () => { going = true; }, leave }); });
  });
}

/** Asks whoever has the place, and hears what that one says. When it is on its way out, waits until it has gone and hears nothing. */
async function wordOf(folder: string): Promise<string> {
  return await new Promise((resolve) => {
    let said = '';
    connect(here.meetingPoint(folder))
      .on('data', (words) => { said += words.toString(); })
      // Nobody has this name any more, or it is not for us to talk to.
      .once('error', ({ code }: NodeJS.ErrnoException) => { said = NOBODY.has(code) ? '' : HERE; })
      .once('close', () => { resolve(said); });
  });
}

export const somebodyStays = async (folder: string): Promise<boolean> => await wordOf(folder) !== '';

/**
 * Two programs on one folder would write over each other's list. The second one
 * asks the first to show itself instead, and gets null: `stays` hears whether the window of
 * that one stands before the person now. When the first is on its way out, the second waits
 * and takes its place.
 */
export async function onlyOne(folder: string, asked: Asked, stays: (isShown: boolean) => void = () => undefined): Promise<TheOne | null> {
  for (;;) {
    const one = await take(folder, asked);
    if (one !== null) return one;
    const word = await wordOf(folder);
    if (word !== '') {
      stays(word === SHOWN);
      return null;
    }
    await new Promise((resolve) => { setTimeout(resolve, AGAIN_AFTER_MS); });
  }
}
