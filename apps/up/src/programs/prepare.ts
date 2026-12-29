import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { type Agent, type Ask, type Launch, type NotNow, type Terminal, nameToTell } from '@gripterm/core';
import { type Program, ask } from './ask';
import { type FullEnv, changed } from './environment';
import type { Found } from './find-program';

/** A program that can be started, and how to follow the agent in it. */
export interface Ready {
  readonly program: Program;
  readonly launch: Launch;
  readonly ask: Ask;
  /** Finds on its screen what somebody has begun to write to it. */
  readonly line: Agent['line'];
}

interface Around {
  readonly env: FullEnv;
  readonly find: (command: string) => Promise<Found | null>;
}

const isFolder = async (folder: string): Promise<boolean> => await stat(folder).then((found) => found.isDirectory(), () => false);

async function lookFor({ title, command }: Agent, folder: string, { find }: Around): Promise<Found | NotNow> {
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

/** Everything it takes to start the agent of a terminal. */
export async function prepare(agent: Agent, terminal: Pick<Terminal, 'conversation' | 'folder' | 'written'>, around: Around): Promise<NotNow | Ready> {
  const { folder, conversation } = terminal;
  const found = await lookFor(agent, folder, around);
  if ('refused' in found) return found;
  const { env } = around;
  const asking: Ask = async (args, change, talk) => await ask({ file: found.file, args: [...found.before, ...args], folder, env: changed(env, change ?? {}), talk });
  const launch = await agent.launch({ name: nameToTell(terminal), folder, conversation, freshId: randomUUID(), env, ask: asking });
  if ('refused' in launch) return launch;
  return { program: { file: found.file, args: [...found.before, ...launch.args], folder, env: changed(env, launch.env) }, launch, ask: asking, line: agent.line };
}
