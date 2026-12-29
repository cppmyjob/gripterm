/**
 * These tests start a browser and real agents, and other programs may keep the computer busy
 * meanwhile. A test is there to find out who hangs, and it does, only later. How late the list
 * may be is judged in a run of its own, see ten-terminals.test.ts.
 */
export const PATIENT = { testTimeout: 300_000, hookTimeout: 300_000 };
export const SOON_MS = 60_000;
export const SOON = { timeout: SOON_MS };
