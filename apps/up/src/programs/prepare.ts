import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { type Agent, type Ask, type Launch, type NotNow, type Terminal, nameToTell } from '@gripterm/core';
import { type Program, ask } from './ask';
import { type FullEnv, changed } from './environment';
import type { Found } from './find-program';

/** Finds on the screen of an agent what somebody has begun to write to it, and what it has said last. */
export type Reads = Pick<Agent, 'line' | 'said' | 'sends'>;

/** A program that can be started, and how to follow the agent in it. */
export interface Ready {
  readonly program: Program;
  readonly launch: Launch;
  readonly ask: Ask;
  readonly reads: Reads;
  /** What the agent is to begin with goes along. */
  readonly hasWords: boolean;
}

export interface Around {
  readonly env: FullEnv;
  readonly find: (command: string) => Promise<Found | null>;
}

const isFolder = async (folder: string): Promise<boolean> => await stat(folder).then((found) => found.isDirectory(), () => false);

/** The program of an agent for this folder, or why there is none. */
export async function lookFor({ title, command }: Agent, folder: string, { find }: Around): Promise<Found | NotNow> {
  const found = await find(command);
  if (found === null) return { refused: `${title} is not on this computer. Install it, then try again: Gripterm looks for "${command}".` };
  // Tomorrow the program may be started somewhere else.
  if (!path.isAbsolute(folder)) return { refused: `Write the whole path of the folder: "${folder}" could be anywhere.` };
  return await isFolder(folder) ? found : { refused: `There is no folder "${folder}".` };
}

/** Why this agent cannot be started in this folder, for the person who wants it; null when it can. */
export async function cannotStart(agent: Agent, folder: string, around: Around): Promise<string | null> {
  const found = await lookFor(agent, folder, around);
  return 'refused' in found ? found.refused : null;
}

/** Starts that program once more in this folder, to ask it something. */
export const askerOf = ({ file, before }: Found, folder: string, env: FullEnv): Ask => async (args, change, talk) => await ask({ file, args: [...before, ...args], folder, env: changed(env, change ?? {}), talk });

/** Everything it takes to start the agent of a terminal. */
export async function prepare(agent: Agent, terminal: Pick<Terminal, 'conversation' | 'firstWords' | 'folder' | 'written'>, around: Around): Promise<NotNow | Ready> {
  const { folder, conversation, firstWords = null } = terminal;
  const found = await lookFor(agent, folder, around);
  if ('refused' in found) return found;
  const { env } = around;
  const asking = askerOf(found, folder, env);
  const launch = await agent.launch({ name: nameToTell(terminal), folder, conversation, freshId: randomUUID(), env, ask: asking });
  if ('refused' in launch) return launch;
  const words = firstWords === null ? [] : agent.beginsWith?.(firstWords) ?? [];
  return { program: { file: found.file, args: [...found.before, ...launch.args, ...words], folder, env: changed(env, launch.env) }, launch, ask: asking, reads: agent, hasWords: words.length > 0 };
}
