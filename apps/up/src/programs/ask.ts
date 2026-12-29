import { type ChildProcess, execFile } from 'node:child_process';
import type { Talk } from '@gripterm/core';
import type { FullEnv } from './environment';

/** What it takes to start a program. */
export interface Program {
  readonly file: string;
  readonly args: readonly string[];
  readonly folder: string;
  readonly env: FullEnv;
  /** Its words go to it as they are, for a program of Windows that has its own ways with quotes. */
  readonly asWritten?: boolean;
  /** For one that wants to be talked to. */
  readonly talk?: Talk | undefined;
}

const LONGEST_MS = 5000;
const LONGEST_ANSWER = 16_777_216;

function converse({ stdin, stdout }: ChildProcess, talk: Talk): void {
  let printed = '';
  let isOver = false;
  const say = (): void => {
    const words = isOver ? '' : talk(printed);
    isOver ||= words === null;
    if (words === null) stdin?.end();
    else if (words !== '') stdin?.write(words);
  };
  // It may be gone, or may never have been there. Then nothing is brought back.
  stdin?.on('error', () => undefined);
  stdout?.on('data', (piece: string) => { printed += piece; say(); });
  say();
}

/** Starts a program out of sight and brings back what it printed; null when there is no whole answer, whatever the reason. A question that is taken back ends its program. */
export async function ask({ file, args, folder, env, asWritten = false, talk }: Program, longestMs = LONGEST_MS, taken?: AbortSignal): Promise<string | null> {
  return await new Promise((resolve) => {
    const child = execFile(file, [...args], { cwd: folder, env, timeout: longestMs, maxBuffer: LONGEST_ANSWER, windowsHide: true, windowsVerbatimArguments: asWritten, signal: taken }, (error, printed) => { resolve(error === null ? printed : null); });
    if (talk !== undefined) converse(child, talk);
  });
}
