import { globSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const PART_OF_AN_ID = /^[\da-f-]{8,}$/u;
const WHOLE_ID = /([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\.jsonl$/u;

/** Where it keeps its settings and its conversations. */
export const homeOf = (env: Readonly<Record<string, string | undefined>>): string => env.CODEX_HOME ?? path.join(homedir(), '.codex');

/** Its number begins with the time it was made, by the clock of this computer. */
const TIME = /^([\da-f]{8})-([\da-f]{4})-7/u;
const HEX = 16;
export function bornAt(id: string): number | null {
  const [, first, second] = TIME.exec(id) ?? [];
  return first === undefined || second === undefined ? null : Number.parseInt(`${first}${second}`, HEX);
}

/** The whole number of a conversation by its beginning; null when nothing has been said in it yet, so there is no file. */
export function wholeId(beginning: string, env: Readonly<Record<string, string | undefined>>): string | null {
  if (!PART_OF_AN_ID.test(beginning)) return null;
  const [file = ''] = globSync(`sessions/*/*/*/rollout-*-${beginning}*.jsonl`, { cwd: homeOf(env) });
  return WHOLE_ID.exec(file)?.[1] ?? null;
}
