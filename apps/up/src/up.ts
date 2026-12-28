import { randomBytes } from 'node:crypto';
import { type Address, type Agent, type Desk, type Settings, type Terminal, USUAL_SETTINGS, type Way, keyOf, turned } from '@gripterm/core';
import { type AgentView, type DeskLetter, type ProgramLetter, type Version, deskLetter } from '@gripterm/protocol';
import { DeskKeeper } from './desk/desk-keeper';
import { Journal } from './journal';
import { LocalLink, type Visitor } from './link/local-link';
import { readPage } from './link/page-files';
import { type Folders, serve } from './link/serve';
import { type FullEnv, ownEnvironment } from './programs/environment';
import { type Found, findProgram } from './programs/find-program';
import { cannotStart, prepare } from './programs/prepare';
import { dataFolder } from './storage/data-folder';
import { DeskFile } from './storage/desk-file';
import { onlyOne } from './storage/only-one';
import { SettingsFile } from './storage/settings-file';
import { KeptProgram } from './terminals/kept-program';
import { Place } from './terminals/place';
import { inWords } from './version';
import { forgetTheAccount } from './window/browser';
import { type AppWindow, WindowKeeper } from './window/window-keeper';

const KEY_BYTES = 32;

export interface UpOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  readonly machineName: string;
  readonly version: Version;
  /** Where a new terminal starts unless the person says otherwise. */
  readonly folder: string;
  readonly windowsBuild: number | null;
  readonly agents: readonly Agent[];
  readonly keeperFile: string;
  readonly pageFolder: string;
  readonly openWindow: (address: string, dataFolder: string) => AppWindow;
  readonly folders: Folders;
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

/** A disk that refuses costs what was to be remembered, not the agents: it is said once, and every next change tries again. */
function remember<Thing>(what: string, file: { readonly write: (thing: Thing) => void }, complain: (words: string) => void): (thing: Thing) => void {
  let refused = false;
  return (thing) => {
    try {
      file.write(thing);
      refused = false;
    } catch (error) {
      if (!refused) complain(`${what} could not be written: ${String(error)}`);
      refused = true;
    }
  };
}

async function viewsOf(agents: readonly Agent[], find: (command: string) => Promise<Found | null>): Promise<readonly AgentView[]> {
  return await Promise.all(agents.map(async ({ kind, title, command }) => ({ kind, title, found: await find(command) !== null })));
}

const lookIn = (env: FullEnv) => async (command: string): Promise<Found | null> => {
  const value = (name: string): string | undefined => Object.entries(env).find(([other]) => other.toUpperCase() === name)?.[1];
  return await findProgram(command, { path: value('PATH'), pathExt: value('PATHEXT'), windows: process.platform === 'win32' });
};

interface Told {
  readonly journal: Journal;
  readonly complain: (words: string) => void;
  /** To every page that is open. */
  readonly tell: (letter: ProgramLetter) => void;
}
interface OpenDesk {
  readonly keeper: DeskKeeper;
  readonly letter: () => DeskLetter;
  /** Those who were running when it was left. */
  readonly running: readonly Address[];
}

/** The desk as it was left, and everything it needs to start its terminals. */
async function openDesk({ env: given, agents, version, windowsBuild, folder, machineName, keeperFile }: UpOptions, data: string, { journal, complain, tell }: Told): Promise<OpenDesk> {
  const env = ownEnvironment(given);
  const around = { env, find: lookIn(env) };
  const views = await viewsOf(agents, around.find);
  const file = new DeskFile(data, machineName);
  const { desk, running, putAside } = file.read(Date.now());
  if (putAside !== null) complain(`The list of terminals could not be read. It was put aside: ${putAside}`);

  const linesFor = changes();
  const letter = (): DeskLetter => deskLetter(keeper.desk, { now: Date.now(), version, windowsBuild, folder, agents: views });
  const keeper = new DeskKeeper(desk, {
    agents,
    prepare: async (agent, terminal) => await prepare(agent, terminal, around),
    cannotStart: async (agent, where) => await cannotStart(agent, where, around),
    place: (size, learn) => new Place({ size, windowsBuild, learn, start: (program, born, hears) => new KeptProgram(keeperFile, program, born, hears) }),
    save: remember('The list of terminals', file, complain),
    changed: (now) => {
      for (const line of linesFor(now)) journal.write(line);
      tell(letter());
    },
  });
  return { keeper, letter, running };
}

/** What was chosen the last time; null when somebody else holds the file. That costs the sizes, and nobody has to go without the agents for it. */
function chosenBefore(file: SettingsFile, complain: (words: string) => void): Settings | null {
  const usual = 'The settings could not be read, so everything has its usual size.';
  try {
    const { settings, putAside } = file.read(Date.now());
    if (putAside !== null) complain(`${usual} They were put aside: ${putAside}`);
    return settings;
  } catch (error) {
    complain(`${usual} What is changed now holds until the window is closed. ${String(error)}`);
    return null;
  }
}

/** How big things are in the window. It holds for every page, and it is there the next time. */
function openSettings(data: string, { complain, tell }: Told): { readonly letter: () => ProgramLetter; readonly turn: (setting: keyof Settings, way: Way) => void } {
  const file = new SettingsFile(data);
  const before = chosenBefore(file, complain);
  // What could not be read is still there, and nobody writes over it.
  const save = before === null ? (): void => undefined : remember('The settings', file, complain);
  let settings = before ?? USUAL_SETTINGS;
  const letter = (): ProgramLetter => ({ kind: 'settings', settings });
  return {
    letter,
    turn: (setting, way) => {
      settings = turned(settings, setting, way);
      save(settings);
      tell(letter());
    },
  };
}

/**
 * The whole program: the list from the disk, the door for the page, the window and
 * the terminals. Ends with the window, and answers with the code for the system.
 */
export async function up(options: UpOptions): Promise<number> {
  const data = dataFolder(options.env, options.home);
  const journal = new Journal(data);
  const complain = (words: string): void => { options.say(words); journal.write(words); };
  let showItself: (() => void) | null = null;
  const one = await onlyOne(data, () => { showItself?.(); });
  if (one === null) { options.say('Gripterm is open already, or it is being updated.'); return 0; }

  const visitors = new Map<string, Visitor>();
  const told: Told = { journal, complain, tell: (letter) => { for (const visitor of visitors.values()) visitor.send(letter); } };
  const settings = openSettings(data, told);
  const { keeper, letter, running } = await openDesk(options, data, told);
  const key = randomBytes(KEY_BYTES).toString('hex');
  const link = new LocalLink(readPage(options.pageFolder), key, (visitor) => {
    visitors.set(visitor.id, visitor);
    visitor.onLeave(() => { visitors.delete(visitor.id); });
    serve(visitor, { keeper, letter }, { settings, folders: options.folders });
    window.connected();
  });
  await link.open();

  const { promise: ended, resolve: end } = Promise.withResolvers<number>();
  const window = new WindowKeeper({
    open: () => {
      journal.write('the window opens');
      return options.openWindow(`${link.address}/#${key}`, data);
    },
    closed: () => { end(0); },
    failed: (why) => { complain(why); end(1); },
  });
  showItself = (): void => { if (visitors.size === 0) window.again(); };
  options.onStop((code, why) => {
    if (why !== undefined) complain(`Gripterm has to stop: ${why}`);
    end(code);
  });
  journal.write(`${inWords(options.version)} started, ${keeper.desk.terminals.length} terminals on the list`);
  window.start();
  void forgetTheAccount(data).then((gone) => { for (const name of gone) journal.write(`an old folder of the window was thrown away, the browser had signed in there: ${name}`); });
  keeper.raise(running);

  const code = await ended;
  one.goes();
  keeper.close();
  options.folders.close();
  window.close();
  await link.close();
  await one.leave();
  journal.write('stopped');
  return code;
}
