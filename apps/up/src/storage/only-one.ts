import { type Socket, connect, createServer } from 'node:net';
import { here } from '../system/here';

/** All that the first says to the second. */
const HERE = 'here';
const AGAIN_AFTER_MS = 100;

/** The only program that works on its folder. */
export interface TheOne {
  /** This program is on its way out. Whoever comes now waits until it has gone. */
  readonly goes: () => void;
  readonly leave: () => Promise<void>;
}

/** Whoever has gone, and one that has not come yet, answers with one of these. */
const NOBODY: ReadonlySet<string | undefined> = new Set(['ENOENT', 'ECONNREFUSED']);

/** Null when the place belongs to somebody already. */
async function take(folder: string, asked: () => void): Promise<TheOne | null> {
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
      caller.end(HERE);
      asked();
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

/** Asks whoever has the place. When that one is on its way out, waits until it has gone and says false. */
export async function somebodyStays(folder: string): Promise<boolean> {
  return await new Promise((resolve) => {
    let said = '';
    connect(here.meetingPoint(folder))
      .on('data', (words) => { said += words.toString(); })
      // Nobody has this name any more, or it is not for us to talk to.
      .once('error', ({ code }: NodeJS.ErrnoException) => { said = NOBODY.has(code) ? '' : HERE; })
      .once('close', () => { resolve(said === HERE); });
  });
}

/**
 * Two programs on one folder would write over each other's list. The second one
 * asks the first to show itself instead, and gets null. When the first is on its
 * way out, the second waits and takes its place.
 */
export async function onlyOne(folder: string, asked: () => void): Promise<TheOne | null> {
  for (;;) {
    const one = await take(folder, asked);
    if (one !== null || await somebodyStays(folder)) return one;
    await new Promise((resolve) => { setTimeout(resolve, AGAIN_AFTER_MS); });
  }
}
