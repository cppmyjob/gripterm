import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { type Agent, type Ask, type Launch, type LaunchPlan, type Model, type NotNow, type Terminal, type Works, goneOnWith, nameToTell } from '@gripterm/core';
import { here } from '../system/here';
import { type Program, ask } from './ask';
import { type FullEnv, changed, pastTheProxy } from './environment';
import type { Found } from './find-program';

/** Finds on the screen of an agent what somebody has begun to write to it, and what it has said last. */
export type Reads = Pick<Agent, 'line' | 'refuses' | 'said' | 'sends' | 'sent'>;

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
  /** The model and the effort it starts with; null when nobody has chosen them. */
  readonly works: Works | null;
}

export interface Around {
  readonly env: FullEnv;
  readonly find: (command: string) => Promise<Found | null>;
  /** The models an agent has named the last time. Left out where nobody wants to know. */
  readonly known?: (kind: string) => readonly Model[];
  /** The folder of the addition to the program of an agent that brings messages; null when there is none. Left out where nobody has any. */
  readonly addition?: (kind: string) => string | null;
  /** Which paper the window has now. Left out where nobody looks. */
  readonly paper?: () => LaunchPlan['paper'];
}

/** The door of Gripterm for the agent of one terminal. */
export interface Doorway {
  readonly url: string;
  readonly key: string;
}
/** Under these names the terminal has its key, and the addition to its program finds the way. */
const KEY = 'GRIPTERM_KEY';
const ADDRESS = 'GRIPTERM_URL';
/** Longer ones an agent takes for something that was pasted, and shows only that. */
const MOST_TYPED = 500;
/** Tomorrow the program may be started somewhere else, so nobody could say what the rest of a path means. */
export const notWhole = (folder: string): string | null => (here.isWhole(folder) ? null : `Write the whole path of the folder: "${folder}" could be anywhere.`);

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
export const askerOf = ({ file, before }: Found, folder: string, env: FullEnv, longestMs?: number): Ask => async (args, change, talk) => await ask({ file, args: [...before, ...args], folder, env: changed(env, change ?? {}), talk }, longestMs);

/** What tells the agent where Gripterm is. The key stands only in the environment of its terminal. */
function throughTheDoor({ door, kind }: Agent, way: Doorway | null, { env, addition }: Around, { keepsToItself }: Launch): { readonly args: readonly string[]; readonly env: FullEnv } {
  const args = way === null ? [] : door?.args({ url: way.url, keyIn: KEY, addition: keepsToItself === true ? null : addition?.(kind) ?? null }) ?? [];
  return { args, env: way === null || args.length === 0 ? env : changed(env, { [KEY]: way.key, [ADDRESS]: way.url, ...pastTheProxy(env) }) };
}

/** With what it goes on: with what was chosen for this terminal, or with what its last turn since then went. The person may have changed it there, or in the conversation before this one. */
async function goesOnWith({ kind, models }: Agent, { works, conversation }: Pick<Terminal, 'conversation' | 'works'>, { env, known }: Around): Promise<Pick<Launch, 'args' | 'env'> & Pick<Ready, 'works'>> {
  if (works === undefined || models === undefined) return { args: [], env: {}, works: null };
  const ids = [conversation?.id, works.before].filter((id) => id !== undefined);
  const turns = await Promise.all(ids.map(async (id) => await models.last(id, works.at, env)));
  const last = turns.find(({ model, effort }) => model !== null || effort !== null) ?? { model: null, effort: null };
  const now = goneOnWith(works, last, known?.(kind) ?? []);
  return { ...models.start(now), works: now };
}

/** Everything it takes to start the agent of a terminal. `way` leads to Gripterm, and is null when the agent is not to hear of that. */
export async function prepare(agent: Agent, terminal: Pick<Terminal, 'conversation' | 'firstWords' | 'folder' | 'works' | 'written'>, around: Around, way: Doorway | null = null): Promise<NotNow | Ready> {
  const { folder, conversation, firstWords = null } = terminal;
  const found = await lookFor(agent, folder, around);
  if ('refused' in found) return found;
  const { env } = around;
  const asking = askerOf(found, folder, env);
  const launch = await agent.launch({ name: nameToTell(terminal), folder, conversation, freshId: randomUUID(), env, ask: asking, paper: around.paper?.() ?? 'dark' });
  if ('refused' in launch) return launch;
  const words = firstWords === null ? [] : agent.beginsWith?.(firstWords) ?? [];
  const door = throughTheDoor(agent, way, around, launch);
  const chosen = await goesOnWith(agent, terminal, around);
  return {
    program: { file: found.file, args: [...found.before, ...launch.args, ...chosen.args, ...door.args, ...words], folder, env: changed(changed(door.env, launch.env), chosen.env) },
    works: chosen.works, launch, ask: asking, reads: agent, hasWords: words.length > 0, hasDoor: door.args.length > 0,
  };
}
