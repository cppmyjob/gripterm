import { randomBytes } from 'node:crypto';
import { type Agent, type Desk, type Terminal, keyOf } from '@gripterm/core';
import { type AgentView, type DeskLetter, deskLetter } from '@gripterm/protocol';
import { DeskKeeper } from './desk/desk-keeper';
import { Journal } from './journal';
import { LocalLink, type Visitor } from './link/local-link';
import { readPage } from './link/page-files';
import { serve } from './link/serve';
import { type FullEnv, ownEnvironment } from './programs/environment';
import { type Found, findProgram } from './programs/find-program';
import { cannotStart, prepare } from './programs/prepare';
import { dataFolder } from './storage/data-folder';
import { DeskFile } from './storage/desk-file';
import { onlyOne } from './storage/only-one';
import { KeptProgram } from './terminals/kept-program';
import { Place } from './terminals/place';
import { type AppWindow, WindowKeeper } from './window/window-keeper';

const KEY_BYTES = 32;

export interface UpOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  readonly machineName: string;
  /** Where a new terminal starts unless the person says otherwise. */
  readonly folder: string;
  readonly windowsBuild: number | null;
  readonly agents: readonly Agent[];
  readonly keeperFile: string;
  readonly pageFolder: string;
  readonly openWindow: (address: string, dataFolder: string) => AppWindow;
  /** For the person who started the program in a console. */
  readonly say: (line: string) => void;
  /** Gives away how to stop the program from outside. */
  readonly onStop: (stop: (code: number, why?: string) => void) => void;
}

/** What a log may know about a terminal. */
const inLog = ({ address, state }: Terminal): string => `terminal ${address.number}: ${state.kind}${state.kind === 'stopped' ? ` (code ${state.code ?? 'none'}${state.why === null ? '' : `, ${state.why}`})` : ''}`;

/** Tells which terminals changed what they do. */
function changes(): (desk: Desk) => readonly string[] {
  let before = new Map<string, string>();
  return ({ terminals }) => {
    const now = new Map(terminals.map((terminal) => [keyOf(terminal.address), inLog(terminal)]));
    const fresh = [...now].filter(([key, line]) => before.get(key) !== line).map(([, line]) => line);
    before = now;
    return fresh;
  };
}

async function viewsOf(agents: readonly Agent[], find: (command: string) => Promise<Found | null>): Promise<readonly AgentView[]> {
  return await Promise.all(agents.map(async ({ kind, title, command }) => ({ kind, title, found: await find(command) !== null })));
}

const lookIn = (env: FullEnv) => async (command: string): Promise<Found | null> => {
  const value = (name: string): string | undefined => Object.entries(env).find(([other]) => other.toUpperCase() === name)?.[1];
  return await findProgram(command, { path: value('PATH'), pathExt: value('PATHEXT'), windows: process.platform === 'win32' });
};

/**
 * The whole program: the list from the disk, the door for the page, the window and
 * the terminals. Ends with the window, and answers with the code for the system.
 */
export async function up(options: UpOptions): Promise<number> {
  const { agents, windowsBuild, folder, say } = options;
  const data = dataFolder(options.env, options.home);
  const journal = new Journal(data);
  let askedAgain: (() => void) | null = null;
  const one = await onlyOne(data, () => { askedAgain?.(); });
  if (one === null) { say('Gripterm is open already.'); return 0; }

  const env = ownEnvironment(options.env);
  const around = { env, find: lookIn(env) };
  const views = await viewsOf(agents, around.find);
  const file = new DeskFile(data, options.machineName);
  const { desk, running, putAside } = file.read(Date.now());
  if (putAside !== null) say(`The list of terminals could not be read. It was put aside: ${putAside}`);

  const visitors = new Map<string, Visitor>();
  const changed = changes();
  const letter = (): DeskLetter => deskLetter(keeper.desk, { now: Date.now(), windowsBuild, folder, agents: views });
  const keeper = new DeskKeeper(desk, {
    agents,
    prepare: async (agent, terminal) => await prepare(agent, terminal, around),
    cannotStart: async (agent, where) => await cannotStart(agent, where, around),
    place: (size, learn) => new Place({ size, windowsBuild, learn, start: (program, born, hears) => new KeptProgram(options.keeperFile, program, born, hears) }),
    save: (now) => { file.write(now); },
    changed: (now) => {
      for (const line of changed(now)) journal.write(line);
      for (const visitor of visitors.values()) visitor.send(letter());
    },
  });

  const key = randomBytes(KEY_BYTES).toString('hex');
  const link = new LocalLink(readPage(options.pageFolder), key, (visitor) => {
    visitors.set(visitor.id, visitor);
    visitor.onLeave(() => { visitors.delete(visitor.id); });
    serve(visitor, keeper, letter);
    window.connected();
  });
  await link.open();

  const { promise: ended, resolve: end } = Promise.withResolvers<number>();
  const window = new WindowKeeper({
    open: () => options.openWindow(`${link.address}/#${key}`, data),
    closed: () => { end(0); },
    failed: (why) => { say(why); journal.write(why); end(1); },
  });
  askedAgain = (): void => { if (visitors.size === 0) window.again(); };
  options.onStop((code, why) => {
    if (why !== undefined) {
      say(`Gripterm has to stop: ${why}`);
      journal.write(why);
    }
    end(code);
  });
  journal.write(`started, ${desk.terminals.length} terminals on the list`);
  window.start();
  keeper.raise(running);

  const code = await ended;
  keeper.close();
  window.close();
  await link.close();
  await one.leave();
  journal.write('stopped');
  return code;
}
