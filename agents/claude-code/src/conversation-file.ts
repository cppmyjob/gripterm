import { globSync } from 'node:fs';
import { homeOf } from './home';

const AN_ID = /^[\da-f-]{8,}$/iu;

/** The program writes a file with the first message. No file: there is nothing to go on with, and asking for it is an error. */
export function hasSomethingToGoOnWith(id: string, env: Readonly<Record<string, string | undefined>>): boolean {
  if (!AN_ID.test(id)) return false;
  return globSync(`projects/*/${id}.jsonl`, { cwd: homeOf(env) }).length > 0;
}
