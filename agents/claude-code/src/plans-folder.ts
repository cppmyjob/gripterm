import { homedir } from 'node:os';
import path from 'node:path';
import type { LaunchPlan } from '@gripterm/core';
import { chosen } from './chosen';
import { homeOf } from './home';

/** The folder of its plans. The setting for that has a place in its documentation. */
export async function plansFolder(plan: Pick<LaunchPlan, 'env' | 'folder'>): Promise<string> {
  const folder = await chosen('plansDirectory', plan);
  if (folder === null) return path.join(homeOf(plan.env), 'plans');
  return /^~[\\/]/u.test(folder) ? path.join(homedir(), folder.slice(1)) : path.resolve(plan.folder, folder);
}
