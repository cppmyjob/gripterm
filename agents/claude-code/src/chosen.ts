import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { LaunchPlan } from '@gripterm/core';
import { homeOf } from './home';

/** What a file of its settings has under this name. One that is not there or cannot be read has nothing. */
async function standsIn(file: string, name: string): Promise<unknown> {
  const settings = await readFile(file, 'utf8').then((text) => JSON.parse(text) as unknown).catch(() => null);
  return typeof settings === 'object' && settings !== null ? (settings as Readonly<Record<string, unknown>>)[name] ?? null : null;
}
const asWords = (value: unknown): string | null => (typeof value === 'string' ? value : null);
export const saidIn = async (file: string, name: string): Promise<string | null> => asWords(await standsIn(file, name));

/** What stands under this name in each of the three files of settings: in the one of the person for this project, in the one everybody has who works on it, and in the one of the person for all. Null where nothing does. */
export interface Everywhere<Value = unknown> {
  readonly theirsHere: Value;
  readonly ofTheProject: Value;
  readonly theirs: Value;
}
export async function everywhere(name: string, { env, folder }: Pick<LaunchPlan, 'env' | 'folder'>): Promise<Everywhere> {
  const files = [path.join(folder, '.claude/settings.local.json'), path.join(folder, '.claude/settings.json'), path.join(homeOf(env), 'settings.json')];
  const [theirsHere, ofTheProject, theirs] = await Promise.all(files.map(async (file) => await standsIn(file, name)));
  return { theirsHere, ofTheProject, theirs };
}

/** What the person has chosen under this name, null when nothing. The settings nearest to the project count. */
export async function chosen(name: string, plan: Pick<LaunchPlan, 'env' | 'folder'>): Promise<string | null> {
  const { theirsHere, ofTheProject, theirs } = await everywhere(name, plan);
  return asWords(theirsHere) ?? asWords(ofTheProject) ?? asWords(theirs);
}

/** They have set a name of this kind for their programs themselves. */
export const hasSet = (name: string, env: LaunchPlan['env']): boolean => Object.keys(env).some((other) => other.toUpperCase() === name);
