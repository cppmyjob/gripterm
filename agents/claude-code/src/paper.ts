import { homedir } from 'node:os';
import path from 'node:path';
import type { Launch, LaunchPlan } from '@gripterm/core';
import { chosen, saidIn } from './chosen';

/** Each of its looks for dark paper has one for light. Whoever has chosen none has the first of them. */
const ON_LIGHT: Readonly<Record<string, string>> = { dark: 'light', 'dark-daltonized': 'light-daltonized', 'dark-ansi': 'light-ansi' };
/** With this one it goes by the paper. It asks the terminal for that, and the console of Windows hands the question on to nobody. So it is told. */
const BY_THE_PAPER = 'auto';
const IT_IS_LIGHT = { COLORFGBG: '0;15' };
const NOTHING = { args: [], env: {} };

/** Before it had a place among the settings it stood there, and there it is found still. */
const oldPlace = (env: LaunchPlan['env']): string => path.join(env.CLAUDE_CONFIG_DIR ?? homedir(), '.claude.json');

/**
 * On light paper it is asked for a light look, for this run alone: nobody's settings are
 * changed. Whoever has chosen a light one, or one of their own, keeps that.
 */
export async function drawsFor({ paper, env, folder }: Pick<LaunchPlan, 'env' | 'folder' | 'paper'>): Promise<Pick<Launch, 'args' | 'env'>> {
  if (paper === 'dark') return NOTHING;
  const look = await chosen('theme', { env, folder }) ?? await saidIn(oldPlace(env), 'theme') ?? 'dark';
  if (look === BY_THE_PAPER) return { args: [], env: IT_IS_LIGHT };
  const light = ON_LIGHT[look];
  return light === undefined ? NOTHING : { args: [`--settings=${JSON.stringify({ theme: light })}`], env: {} };
}
