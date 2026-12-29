import { globSync } from 'node:fs';
import path from 'node:path';
import { homeOf } from './home';

const AN_ID = /^[\da-f-]{8,}$/iu;

/** Where a conversation is written down; null when nothing was said in it yet. It may move to the folder of another project with the person. */
export function fileOf(id: string, env: Readonly<Record<string, string | undefined>>): string | null {
  if (!AN_ID.test(id)) return null;
  const [file] = globSync(`projects/*/${id}.jsonl`, { cwd: homeOf(env) });
  return file === undefined ? null : path.join(homeOf(env), file);
}
