import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import type { LaunchPlan } from '@gripterm/core';
import { homeOf } from './home';

/** The setting for that has a place in its documentation. A file that is not there or cannot be read chooses nothing. */
async function chosenIn(file: string): Promise<string | null> {
  const settings = await readFile(file, 'utf8').then((text) => JSON.parse(text) as unknown).catch(() => null);
  if (typeof settings !== 'object' || settings === null || !('plansDirectory' in settings)) return null;
  return typeof settings.plansDirectory === 'string' ? settings.plansDirectory : null;
}

/** The folder of its plans. The settings nearest to the project count. */
export async function plansFolder({ env, folder }: Pick<LaunchPlan, 'env' | 'folder'>): Promise<string> {
  const home = homeOf(env);
  const files = ['.claude/settings.local.json', '.claude/settings.json'].map((file) => path.join(folder, file));
  const chosen = (await Promise.all([...files, path.join(home, 'settings.json')].map(chosenIn))).find((one) => one !== null);
  if (chosen === undefined) return path.join(home, 'plans');
  return /^~[\\/]/u.test(chosen) ? path.join(homedir(), chosen.slice(1)) : path.resolve(folder, chosen);
}
