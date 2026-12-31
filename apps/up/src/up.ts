import { randomBytes } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { type Address, type Agent, type Arrangement, type DIALS, type Desk, type Settings, type Terminal, USUAL_SETTINGS, type Way, keyOf, sameAddress, toClose, turned } from '@gripterm/core';
import { type AgentView, type DeskLetter, type ProgramLetter, type Version, type WordsView, deskLetter } from '@gripterm/protocol';
import { DeskKeeper } from './desk/desk-keeper';
import { startOrder } from './desk/start-order';
import { Door } from './door/door';
import { WithWhat } from './door/with-what';
import { committed } from './files/committed';
import { copies, tidyCopies } from './files/copies';
import { deeds } from './files/deeds';
import { Folders as Listing } from './files/folders';
import { Keepers } from './files/keepers';
import type { Knows } from './files/knows';
import { allNames } from './files/names';
import { Reach } from './files/reach';
import { texts } from './files/texts';
import { Works } from './files/works';
import { buttons } from './git/buttons';
import { Errands } from './git/errands';
import { Git } from './git/git';
import { ToServer } from './git/to-server';
import { Journal } from './journal';
import { answersFrom } from './link/answers';
import { LocalLink, type Visitor } from './link/local-link';
import { readPage } from './link/page-files';
import { serve } from './link/serve';
import { type FullEnv, ownEnvironment } from './programs/environment';
import { type Found, findProgram } from './programs/find-program';
import { earlier } from './programs/earlier';
import { Models } from './programs/models';
import { cannotStart, prepare } from './programs/prepare';
import { Conversations } from './storage/conversations';
import { Drafts } from './storage/drafts';
import { dataFolder } from './storage/data-folder';
import { DeskFile } from './storage/desk-file';
import { Memo } from './storage/memo';
import { onlyOne } from './storage/only-one';
import { SettingsFile } from './storage/settings-file';
import { Settled } from './storage/settled';
import { here } from './system/here';
import type { Elsewhere, Folders, Tortoises } from './system/system';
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
  readonly programs: Elsewhere;
  readonly tortoises: Tortoises;
  /** For the person who started the program in a console. */
  readonly say: (line: string) => void;
  /** Gives away how to stop the program from outside. */
  readonly onStop: (stop: (code: number, why?: string) => void) => void;
}

/** What a log may know about a terminal. */
const inLog = ({ address, state }: Terminal): string => `terminal ${address.number}: ${state.kind}${state.kind === 'stopped' ? ` (code ${state.code ?? 'none'}${state.why === null ? '' : `, ${state.why}`})` : ''}`;

/** Tells which terminals changed what they do, and which are not on the list any more. */
function changes(): (desk: Desk) => readonly string[] {
  let before = new Map<string, string>();
  let due: readonly string[] = [];
  return (desk) => {
    const now = new Map(desk.terminals.map((terminal) => [keyOf(terminal.address), inLog(terminal)]));
    const fresh = [...now].filter(([key, line]) => before.get(key) !== line).map(([, line]) => line);
    const gone = [...before].filter(([key]) => !now.has(key)).map(([key, line]) => `${line.slice(0, line.indexOf(':'))}: closed${due.includes(key) ? ' by itself' : ''}`);
    before = now;
    due = toClose(desk).map(keyOf);
    return [...fresh, ...gone];
  };
}

/** Tells only what is not the same as the last time. */
function whenOthers<Thing>(tell: (thing: Thing) => void): (thing: Thing) => void {
  let last = '';
  return (thing) => {
    const now = JSON.stringify(thing);
    if (now !== last) tell(thing);
    last = now;
  };
}

async function viewsOf(agents: readonly Agent[], find: (command: string) => Promise<Found | null>): Promise<readonly AgentView[]> {
  return await Promise.all(agents.map(async ({ kind, title, mark, command }) => ({ kind, title, mark, found: await find(command) !== null })));
}

const lookIn = (env: FullEnv) => async (command: string): Promise<Found | null> => {
  const folders = Object.entries(env).find(([name]) => name.toUpperCase() === 'PATH')?.[1];
  return await findProgram(command, { path: folders, endings: here.endings(env) });
};

/** The git of the person; null when there is none. */
async function gitOf(env: FullEnv): Promise<string | null> {
  const found = await lookIn(env)('git');
  return found !== null && await here.isRealGit(found.file, env) ? found.file : null;
}

interface Told {
  readonly journal: Journal;
  readonly complain: (words: string) => void;
  /** To every page that is open. */
  readonly tell: (letter: ProgramLetter) => void;
}
interface OpenDesk {
  readonly keeper: DeskKeeper;
  /** Answers what a page asks about the files of this computer. */
  readonly answer: ReturnType<typeof answersFrom>;
  readonly errands: Errands;
  /** For the agents that run here. */
  readonly door: Door;
  readonly letter: () => DeskLetter;
  /** Those who were running when it was left. */
  readonly running: readonly Address[];
  /** Nothing is written down any more. */
  readonly end: () => void;
}

/** Windows may give a folder with a short name, and an agent writes the long one. It may also name one that is not there. */
function longName(folder: string): string {
  try {
    return realpathSync.native(folder);
  } catch {
    return folder;
  }
}

/** The files of this computer, as they are seen from the terminals. */
function filesAround({ keeper, conversations, drafts, models, data }: { readonly keeper: DeskKeeper; readonly conversations: Conversations; readonly drafts: Drafts; readonly models: Models; readonly data: string }, { env: given, home, agents, programs, tortoises }: UpOptions, { tell, journal }: Told): Pick<OpenDesk, 'answer' | 'errands'> & { readonly works: Works; readonly reach: Reach } {
  const env = ownEnvironment(given);
  const { locale } = Intl.DateTimeFormat().resolvedOptions();
  const reach = new Reach(() => keeper.desk.terminals.flatMap(({ folder, places }) => [folder, ...(places?.added ?? [])]));
  const git = new Git({ find: async () => await gitOf(env), env });
  const listing = new Listing(git, reach);
  const works = new Works({
    git, reach, home, env, agents, locale, tortoises,
    temp: longName(tmpdir()),
    desk: () => keeper.desk,
    learn: (terminal, news) => { keeper.learn(terminal, news); },
    stirred: (terminal) => { tell({ kind: 'stirred', terminal }); },
  });
  const about = (folder: string): ReturnType<Works['about']> => works.about(folder);
  const errands = new Errands({
    about, works: (folder) => works.isBusy(folder), over: (folder) => { works.over(folder); },
    server: new ToServer({ git, env, login: async () => await tortoises.login() }),
    tell: (all) => { tell({ kind: 'errands', errands: all }); },
    journal: (line) => { journal.write(line); },
  });
  const elsewhere: Knows['elsewhere'] = async (wanted) => (wanted.what === 'browser' ? await programs.open(wanted) : await reach.to(wanted.path, async () => await programs.open(wanted)));
  const roots = (): readonly string[] => keeper.desk.terminals.flatMap(({ folder, places }) => [folder, ...(places?.added ?? []), ...(places?.found ?? [])]);
  return { works, reach, errands, answer: answersFrom({
    ...texts({ reach, home, locale, drafts }), ...copies(data), ...committed({ git, reach, locale }), ...buttons({ errands, about, reach, home, tortoises }), ...works.knows, ...deeds({ reach, env, roots }), elsewhere, ...earlier({ agents, notesOf: (kind) => conversations.notesOf(kind), around: { env, find: lookIn(env) }, desk: () => keeper.desk }),
    models: async (asked) => await models.models(asked),
    folders: async ({ paths }) => ({ folders: await Promise.all(paths.map(async (folder) => await listing.list(folder))) }),
    names: async ({ folders }) => ({ folders: await allNames(folders, { git, reach, keepers: new Keepers(home) }) }),
  }) };
}

/** The desk as it was left, and everything it needs to start its terminals. `doorAt` tells where their agents find its door. */
async function openDesk(options: UpOptions, data: string, { journal, complain, tell }: Told, doorAt: () => string): Promise<OpenDesk> {
  const { env: given, agents, version, windowsBuild, folder, machineName, keeperFile } = options;
  const env = ownEnvironment(given);
  const models: Models = new Models({ agents, around: { env, find: lookIn(env) }, folder: data });
  const around = { env, find: lookIn(env), known: (kind: string) => models.known(kind) };
  const views = await viewsOf(agents, around.find);
  const file = new DeskFile(data, machineName);
  const { desk, running, putAside } = file.read(Date.now());
  if (putAside !== null) complain(`The list of terminals could not be read. It was put aside: ${putAside}`);

  const memo = new Memo('The list of terminals', file, complain);
  const settled = new Settled(desk, (now) => { memo.write(now); });
  const conversations = new Conversations(data, complain);
  const linesFor = changes();
  const tellWords = whenOthers<readonly WordsView[]>((words) => { tell({ kind: 'words', words }); });
  const letter = (): DeskLetter => deskLetter(keeper.desk, { now: Date.now(), version, system: here.name, windowsBuild, folder, agents: views });
  const keeper = new DeskKeeper(desk, {
    agents,
    prepare: async (agent, terminal, hasDoor) => await prepare(agent, terminal, around, door.wayFor(terminal.address, hasDoor)),
    cannotStart: async (agent, wanted) => await cannotStart(agent, wanted, around),
    place: (size, tells, whose) => new Place({ size, windowsBuild, ...tells, named: (words) => { void works.hear(whose, words); }, start: (program, born, hears) => new KeptProgram(keeperFile, program, born, hears) }),
    conversations,
    save: (now) => { settled.write(now); },
    changed: (now, words) => {
      for (const line of linesFor(now)) journal.write(line);
      works.changed(now);
      tell(letter());
      tellWords(words);
      door.changed();
    },
  });
  const { works, reach, answer, errands } = filesAround({ keeper, conversations, drafts: new Drafts(data, complain), models, data }, options, { journal, complain, tell });
  const door: Door = new Door({
    keeper, url: doorAt, version: version.number, agents: () => views.filter(({ found }) => found).map(({ kind }) => kind),
    withWhat: new WithWhat({ agents, env, models }), looksAt: async (wanted) => await reach.allows(wanted), journal: (line) => { journal.write(line); },
  });
  const end = (): void => {
    settled.end();
    memo.end();
    conversations.end();
  };
  return { keeper, letter, running, answer, errands, door, end };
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

interface OpenSettings {
  readonly letter: () => ProgramLetter;
  readonly inFront: () => Address | undefined;
  readonly bringToFront: (terminal: Address) => void;
  /** Nothing is written down any more. */
  readonly end: () => void;
  readonly turn: (setting: keyof typeof DIALS, way: Way) => void;
  readonly arrange: (files: Arrangement) => void;
  readonly openMarkdown: (how: Settings['markdown']) => void;
}

/** How big things are in the window, where they are and how they open. It holds for every page, and it is there the next time. */
function openSettings(data: string, { complain, tell }: Told): OpenSettings {
  const file = new SettingsFile(data);
  const before = chosenBefore(file, complain);
  // What could not be read is still there, and nobody writes over it.
  const memo = new Memo('The settings', before === null ? { write: (): void => undefined } : file, complain);
  let settings = before ?? USUAL_SETTINGS;
  const letter = (): ProgramLetter => ({ kind: 'settings', settings });
  const become = (next: Settings): void => {
    settings = next;
    memo.write(settings);
    tell(letter());
  };
  // The page knows where it is, so nobody is told.
  const bringToFront = (inFront: Address): void => {
    if (settings.inFront !== undefined && sameAddress(settings.inFront, inFront)) return;
    settings = { ...settings, inFront };
    memo.write(settings);
  };
  return {
    letter, bringToFront,
    inFront: () => settings.inFront,
    end: () => { memo.end(); },
    turn: (setting, way) => { become(turned(settings, setting, way)); },
    arrange: (files) => { become({ ...settings, files }); },
    openMarkdown: (markdown) => { become({ ...settings, markdown }); },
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
  let showItself: (() => Promise<boolean>) | null = null;
  const one = await onlyOne(data, (): Promise<boolean> | undefined => showItself?.(), (isShown) => { if (!isShown) options.say('Gripterm is open already, or it is being updated.'); });
  if (one === null) return 0;

  const visitors = new Map<string, Visitor>();
  const told: Told = { journal, complain, tell: (letter) => { for (const visitor of visitors.values()) visitor.send(letter); } };
  const settings = openSettings(data, told);
  const { keeper, letter, running, answer, errands, door, end: endOfDesk } = await openDesk(options, data, told, () => link.agents);
  const key = randomBytes(KEY_BYTES).toString('hex');
  const link = new LocalLink(readPage(options.pageFolder), key, (visitor) => {
    visitors.set(visitor.id, visitor);
    visitor.onLeave(() => {
      visitors.delete(visitor.id);
      if (visitors.size === 0) window.left();
      journal.write('a page has gone');
    });
    serve(visitor, { keeper, letter }, { settings, folders: options.folders, answer, errands: () => ({ kind: 'errands', errands: errands.now }) });
    window.connected();
  }, (request, response) => { door.hear(request, response); });
  await link.open();

  const { promise: ended, resolve: end } = Promise.withResolvers<number>();
  const window = new WindowKeeper({
    open: () => {
      journal.write('the window opens');
      return options.openWindow(`${link.address}/#${key}`, data);
    },
    closed: () => {
      journal.write('the window is closed');
      end(0);
    },
    failed: (why) => { complain(why); end(1); },
  });
  showItself = async () => await window.comes(visitors.size > 0);
  options.onStop((code, why) => {
    if (why !== undefined) complain(`Gripterm has to stop: ${why}`);
    end(code);
  });
  journal.write(`${inWords(options.version)} started, ${keeper.desk.terminals.length} terminals on the list`);
  window.start();
  void tidyCopies(data);
  void forgetTheAccount(data).then((gone) => { for (const name of gone) journal.write(`an old folder of the window was thrown away, the browser had signed in there: ${name}`); });
  keeper.raise(startOrder(running, keeper.desk.terminals, settings.inFront()));

  const code = await ended;
  one.goes();
  keeper.close();
  endOfDesk();
  settings.end();
  const isOver = errands.close();
  options.folders.close();
  window.close();
  await link.close();
  await one.leave();
  // Files that are being changed are done first. Nobody sees a window for that long, and the next one may open.
  await isOver;
  journal.write('stopped');
  return code;
}
