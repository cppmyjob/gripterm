import { existsSync } from 'node:fs';
import { homedir, hostname, release } from 'node:os';
import path from 'node:path';
import { AGENTS } from './agents';
import { ownEnvironment } from './programs/environment';
import { type UpOptions, up } from './up';
import { VERSION, inWords } from './version';
import { findBrowser } from './window/browser';
import { openWindow } from './window/open-window';

const HOW_TO = `gripterm up           opens a window with your coding agents
gripterm --version    says which version this is and what it was built from

Close the window to stop the agents. The next time the list and the
conversations are there again.`;
const WRONG_USE = 2;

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

/** The third number of the version of Windows; null on anything else. */
const windowsBuild = (): number | null => (process.platform === 'win32' ? Number(release().split('.')[2]) : null);

/** The command line. Answers with the code for the system. */
export async function main(args: readonly string[], { env, say, exists }: World = REAL): Promise<number> {
  if (args.length === 1 && args[0] === '--version') {
    say(inWords(VERSION));
    return 0;
  }
  if (args.length !== 1 || args[0] !== 'up') {
    say(HOW_TO);
    return args[0] === '--help' ? 0 : WRONG_USE;
  }
  const browser = findBrowser(env, exists);
  if (browser === null) {
    say('Gripterm needs Microsoft Edge or Google Chrome to draw its window.');
    return 1;
  }
  say('Gripterm opens in a window of its own. Close the window to stop the agents.\nThey end with this console too, and then nobody asks.');
  const extra = (env.GRIPTERM_WINDOW_ARGS ?? '').split(' ').filter((flag) => flag !== '');
  return await up({
    env,
    home: homedir(),
    machineName: hostname(),
    version: VERSION,
    // pnpm starts a script from its own folder and says here where the person was.
    folder: env.INIT_CWD ?? process.cwd(),
    windowsBuild: windowsBuild(),
    agents: AGENTS,
    keeperFile: path.join(import.meta.dirname, 'keeper.mjs'),
    pageFolder: path.join(import.meta.dirname, 'page'),
    openWindow: (address, data) => openWindow({ browser, extra, env: ownEnvironment(env) }, address, data),
    say,
    onStop: whenItEnds,
  });
}
