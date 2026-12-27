import { createHash } from 'node:crypto';
import { type Socket, connect, createServer } from 'node:net';

const NAME_LENGTH = 16;
/** All that the first says to the second. */
const HERE = 'here';
const AGAIN_AFTER_MS = 100;

/** The system frees such a name by itself when its program is gone, however it went. */
const nameOf = (folder: string): string => `\\\\.\\pipe\\gripterm-${createHash('sha256').update(folder.toLowerCase()).digest('hex').slice(0, NAME_LENGTH)}`;

/** The only program that works on its folder. */
export interface TheOne {
  /** This program is on its way out. Whoever comes now waits until it has gone. */
  readonly goes: () => void;
  readonly leave: () => Promise<void>;
}

/** Null when the place belongs to somebody already. */
async function take(folder: string, asked: () => void): Promise<TheOne | null> {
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
    };
    server.once('error', () => { resolve(null); });
    server.listen(nameOf(folder), () => { resolve({ goes: () => { going = true; }, leave }); });
  });
}

/** Asks whoever has the place. When that one is on its way out, waits until it has gone and says false. */
export async function somebodyStays(folder: string): Promise<boolean> {
  return await new Promise((resolve) => {
    let said = '';
    connect(nameOf(folder))
      .on('data', (words) => { said += words.toString(); })
      // Nobody has this name any more, or it is not for us to talk to.
      .once('error', ({ code }: NodeJS.ErrnoException) => { said = code === 'ENOENT' ? '' : HERE; })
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
