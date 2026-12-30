import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { type Agent, type Ask, type Launch, type NotNow, type Terminal, nameToTell } from '@gripterm/core';
import { type Program, ask } from './ask';
import { type FullEnv, changed, pastTheProxy } from './environment';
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
  /** And so does where it finds Gripterm. */
  readonly hasDoor: boolean;
}

export interface Around {
  readonly env: FullEnv;
  readonly find: (command: string) => Promise<Found | null>;
}

/** The door of Gripterm for the agent of one terminal. */
export interface Doorway {
  readonly url: string;
  readonly key: string;
}
/** Under this name the terminal has its key. */
const KEY = 'GRIPTERM_KEY';
/** Longer ones an agent takes for something that was pasted, and shows only that. */
const MOST_TYPED = 500;
/** On Windows a path without a drive goes on from wherever a program is, and so does one in the way of another shell: `/c/shop`. */
const WITH_ITS_ROOT = /^(?:[a-z]:|[\\/]{2})[\\/]?/iu;
/** Tomorrow the program may be started somewhere else, so nobody could say what the rest of a path means. */
export const notWhole = (folder: string): string | null => (path.isAbsolute(folder) && (process.platform !== 'win32' || WITH_ITS_ROOT.test(folder)) ? null : `Write the whole path of the folder: "${folder}" could be anywhere.`);

const isFolder = async (folder: string): Promise<boolean> => await stat(folder).then((found) => found.isDirectory(), () => false);

/** The program of an agent for this folder, or why there is none. */
export async function lookFor({ title, command }: Agent, folder: string, { find }: Around): Promise<Found | NotNow> {
  const found = await find(command);
  if (found === null) return { refused: `${title} is not on this computer. Install it, then try again: Gripterm looks for "${command}".` };
  const refused = notWhole(folder);
  if (refused !== null) return { refused };
  return await isFolder(folder) ? found : { refused: `There is no folder "${folder}".` };
}

/** Words that no program takes at its start are typed into the line of the agent, and there is no room for a whole text. */
const cannotTake = ({ title, beginsWith }: Agent, words: string): string | null => (beginsWith === undefined && (words.length > MOST_TYPED || /[\n\t]/u.test(words)) ? `${title} takes one line of at most ${MOST_TYPED} signs to begin with. Write the task into a file and name that file here.` : null);

/** Why this agent cannot be started in this folder and with these words, for whoever wants it; null when it can. */
export async function cannotStart(agent: Agent, { folder, words }: { readonly folder: string; readonly words: string }, around: Around): Promise<string | null> {
  const found = await lookFor(agent, folder, around);
  return 'refused' in found ? found.refused : cannotTake(agent, words);
}

/** Starts that program once more in this folder, to ask it something. */
export const askerOf = ({ file, before }: Found, folder: string, env: FullEnv): Ask => async (args, change, talk) => await ask({ file, args: [...before, ...args], folder, env: changed(env, change ?? {}), talk });

/** What tells the agent where Gripterm is. The key stands only in the environment of its terminal. */
function throughTheDoor({ door }: Agent, way: Doorway | null, env: FullEnv): { readonly args: readonly string[]; readonly env: FullEnv } {
  const args = way === null ? [] : door?.args({ url: way.url, keyIn: KEY }) ?? [];
  return { args, env: way === null || args.length === 0 ? env : changed(env, { [KEY]: way.key, ...pastTheProxy(env) }) };
}

/** Everything it takes to start the agent of a terminal. `way` leads to Gripterm, and is null when the agent is not to hear of that. */
export async function prepare(agent: Agent, terminal: Pick<Terminal, 'conversation' | 'firstWords' | 'folder' | 'written'>, around: Around, way: Doorway | null = null): Promise<NotNow | Ready> {
  const { folder, conversation, firstWords = null } = terminal;
  const found = await lookFor(agent, folder, around);
  if ('refused' in found) return found;
  const { env } = around;
  const asking = askerOf(found, folder, env);
  const launch = await agent.launch({ name: nameToTell(terminal), folder, conversation, freshId: randomUUID(), env, ask: asking });
  if ('refused' in launch) return launch;
  const words = firstWords === null ? [] : agent.beginsWith?.(firstWords) ?? [];
  const door = throughTheDoor(agent, way, env);
  return {
    program: { file: found.file, args: [...found.before, ...launch.args, ...door.args, ...words], folder, env: changed(door.env, launch.env) },
    launch, ask: asking, reads: agent, hasWords: words.length > 0, hasDoor: door.args.length > 0,
  };
}
