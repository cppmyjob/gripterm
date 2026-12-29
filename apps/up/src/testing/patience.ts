import { rm } from 'node:fs/promises';

/**
 * For tests that start real programs. Checks run beside each other, and then Windows takes
 * seconds to start each of them. A test is there to find out who hangs, and it does, only later.
 */
export const PATIENT = { testTimeout: 120_000, hookTimeout: 120_000 };

/** Takes the folder of a test away. Whoever has run in it may still be on the way out and hold it, so each time this waits a little longer. */
export const clear = async (folder: string): Promise<void> => { await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); };
