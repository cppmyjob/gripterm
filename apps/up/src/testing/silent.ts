import type { Agent } from '@gripterm/core';

const nothing = (): null => null;

/** An agent whose screen says nothing at all. */
export const SILENT: Pick<Agent, 'line' | 'said' | 'sends'> = { line: nothing, said: nothing, sends: ['\r'] };
