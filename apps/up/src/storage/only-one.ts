import { createHash } from 'node:crypto';
import { type Server, connect, createServer } from 'node:net';

const NAME_LENGTH = 16;

/** The system frees such a name by itself when its program is gone, however it went. */
const nameOf = (folder: string): string => `\\\\.\\pipe\\gripterm-${createHash('sha256').update(folder.toLowerCase()).digest('hex').slice(0, NAME_LENGTH)}`;

/** The only program that works on its folder. */
export interface TheOne {
  readonly leave: () => Promise<void>;
}

const leaving = (server: Server): TheOne => ({ leave: async () => { await new Promise<void>((resolve) => { server.close(() => { resolve(); }); }); } });

/**
 * Two programs on one folder would write over each other's list. The second one
 * asks the first to show itself instead, and gets null.
 */
export async function onlyOne(folder: string, asked: () => void): Promise<TheOne | null> {
  const name = nameOf(folder);
  return await new Promise((resolve) => {
    const server = createServer((caller) => {
      // Being called is the whole message.
      caller.destroy();
      asked();
    });
    server.once('error', () => {
      const call = connect(name);
      // Even when the other one is leaving at this very moment: it was there first.
      const called = (): void => { call.destroy(); resolve(null); };
      call.once('connect', called).once('error', called);
    });
    server.listen(name, () => { resolve(leaving(server)); });
  });
}
