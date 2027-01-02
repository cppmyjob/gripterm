import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { LaunchPlan } from '@gripterm/core';
import { homeOf } from './home';

/** What a file of its settings says under this name. One that is not there or cannot be read says nothing. */
export async function saidIn(file: string, name: string): Promise<string | null> {
  const settings = await readFile(file, 'utf8').then((text) => JSON.parse(text) as unknown).catch(() => null);
  const said = typeof settings === 'object' && settings !== null ? (settings as Readonly<Record<string, unknown>>)[name] : null;
  return typeof said === 'string' ? said : null;
}

/** What the person has chosen under this name, null when nothing. The settings nearest to the project count. */
export async function chosen(name: string, { env, folder }: Pick<LaunchPlan, 'env' | 'folder'>): Promise<string | null> {
  const ofTheProject = ['.claude/settings.local.json', '.claude/settings.json'].map((file) => path.join(folder, file));
  const all = await Promise.all([...ofTheProject, path.join(homeOf(env), 'settings.json')].map(async (file) => await saidIn(file, name)));
  return all.find((one) => one !== null) ?? null;
}
