import { execFile } from 'node:child_process';
import type { FullEnv } from './environment';

/** What it takes to start a program. */
export interface Program {
  readonly file: string;
  readonly args: readonly string[];
  readonly folder: string;
  readonly env: FullEnv;
}

const LONGEST_MS = 5000;
const LONGEST_ANSWER = 1_048_576;

/** Starts a program out of sight and brings back what it printed; null when there is no whole answer, whatever the reason. */
export async function ask({ file, args, folder, env }: Program, longestMs = LONGEST_MS): Promise<string | null> {
  return await new Promise((resolve) => {
    execFile(file, [...args], { cwd: folder, env, timeout: longestMs, maxBuffer: LONGEST_ANSWER, windowsHide: true }, (error, printed) => { resolve(error === null ? printed : null); });
  });
}
