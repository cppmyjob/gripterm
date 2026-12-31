import { existsSync } from 'node:fs';
import { homedir, hostname, release } from 'node:os';
import path from 'node:path';
import { AGENTS } from './agents';
import { ownEnvironment } from './programs/environment';
import { dataFolder } from './storage/data-folder';
import { Elsewhere } from './system/windows/elsewhere';
import { Tortoises } from './system/windows/tortoise';
import { FolderWindow } from './system/windows/folder-window';
import { showMessage } from './system/windows/message';
import { shortcut } from './system/windows/shortcut';
import { type UpOptions, up } from './up';
import { Npm } from './update/npm';
import { update } from './update/update';
import { VERSION, inWords } from './version';
import { findBrowser } from './window/browser';
import { openWindow } from './window/open-window';

const HOW_TO = `gripterm up                  opens a window with your coding agents
gripterm shortcut            puts Gripterm on the desktop: from there it opens without a console
gripterm update [version]    installs the newest version, or the one you name
gripterm --version           says which version this is and what it was built from

Close the window to stop the agents. The next time the list and the
conversations are there again.`;
const HELLO = 'Gripterm opens in a window of its own. Close the window to stop the agents.\nThey end with this console too, and then nobody asks.';
const WRONG_USE = 2;
/** The shortcut says so: there is a console, and nobody sees it. */
const UNSEEN = '--no-console';

interface World {
  readonly env: UpOptions['env'];
  readonly say: (line: string) => void;
  readonly exists: (file: string) => boolean;
}

const REAL: World = { env: process.env, say: (line) => { process.stdout.write(`${line}\n`); }, exists: existsSync };

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Whatever ends the program, it ends in order: the list first, then the agents, then the window. */
function whenItEnds(stop: (code: number, why?: string) => void): void {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) process.on(signal, () => { stop(0); });
  process.on('uncaughtException', (error) => { stop(1, wordsOf(error)); });
  process.on('unhandledRejection', (reason) => { stop(1, wordsOf(reason)); });
}

/** Windows tells npm nothing of a Ctrl+C, so it would go on alone and nobody would say what came of it. */
function letNpmFinish(say: World['say']): void {
  for (const signal of ['SIGINT', 'SIGBREAK'] as const) process.on(signal, () => { say('npm cannot be stopped halfway. It takes a few seconds.'); });
}

/** pnpm starts a script from its own folder and says here where the person was. */
const whereThePersonWas = (env: World['env']): string => env.INIT_CWD ?? process.cwd();

/** The third number of the version of Windows; null on anything else. */
const windowsBuild = (): number | null => (process.platform === 'win32' ? Number(release().split('.')[2]) : null);

async function openTheWindow({ env, say, exists }: World, hello: () => void): Promise<number> {
  const browser = findBrowser(env, exists);
  if (browser === null) {
    say('Gripterm needs Microsoft Edge or Google Chrome to draw its window.');
    return 1;
  }
  hello();
  const extra = (env.GRIPTERM_WINDOW_ARGS ?? '').split(' ').filter((flag) => flag !== '');
  return await up({
    env,
    home: homedir(),
    machineName: hostname(),
    version: VERSION,
    folder: whereThePersonWas(env),
    windowsBuild: windowsBuild(),
    agents: AGENTS,
    keeperFile: path.join(import.meta.dirname, 'keeper.mjs'),
    pageFolder: path.join(import.meta.dirname, 'page'),
    openWindow: (address, data) => openWindow({ browser, extra, env: ownEnvironment(env) }, address, data),
    programs: new Elsewhere(ownEnvironment(env)),
    tortoises: new Tortoises(ownEnvironment(env)),
    folders: new FolderWindow(ownEnvironment(env), path.join(import.meta.dirname, 'gripterm.ico')),
    say,
    onStop: whenItEnds,
  });
}

/** For somebody who has clicked and sees no console: every word is a message, and the last one has to be read before the program goes. */
async function withoutConsole(world: World): Promise<number> {
  const shown: Promise<void>[] = [];
  const say = (line: string): void => { shown.push(showMessage(line, ownEnvironment(world.env))); };
  const code = await openTheWindow({ ...world, say }, () => undefined).catch((error: unknown) => {
    say(wordsOf(error));
    return 1;
  });
  await Promise.all(shown);
  return code;
}

/** What each command does with the one word that may follow it. Null when it does not know that word. */
const COMMANDS: Readonly<Record<string, (world: World, word: string | undefined) => Promise<number | null>>> = {
  up: async (world, how) => {
    if (how === UNSEEN) return await withoutConsole(world);
    return how === undefined ? await openTheWindow(world, () => { world.say(HELLO); }) : null;
  },
  shortcut: async ({ env, say }, more) => (more === undefined ? await shortcut({ env: ownEnvironment(env), folder: whereThePersonWas(env), program: import.meta.dirname, say }) : null),
  update: async ({ env, say }, wanted) => await update({ wanted: wanted ?? null, version: VERSION.number, folder: import.meta.dirname, data: dataFolder(env, homedir()), npm: new Npm(ownEnvironment(env)), say, halfway: () => { letNpmFinish(say); } }),
  '--version': async ({ say }, more) => {
    if (more !== undefined) return null;
    say(inWords(VERSION));
    return await Promise.resolve(0);
  },
};

/** The command line. Answers with the code for the system. */
export async function main([command = '', word, ...more]: readonly string[], world: World = REAL): Promise<number> {
  const does = Object.hasOwn(COMMANDS, command) && more.length === 0 ? COMMANDS[command] : undefined;
  const code = await does?.(world, word) ?? null;
  if (code !== null) return code;
  world.say(HOW_TO);
  return command === '--help' ? 0 : WRONG_USE;
}
