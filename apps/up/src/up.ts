import { randomBytes } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { type Address, type Agent, boardOf, newlyBegun, withLanes } from '@gripterm/core';
import { type AgentView, type BoardLetter, type DeskLetter, type Version, type WordsView, boardLetter, deskLetter, doneIn } from '@gripterm/protocol';
import { boardChanges } from './board/board-changes';
import { WorkflowFiles } from './board/workflow-files';
import { Workflows } from './board/workflows';
import { isLost } from './desk/lost';
import { DeskKeeper } from './desk/desk-keeper';
import { changes } from './desk/log-lines';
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
import { DoneFiles } from './storage/done-files';
import { Memo } from './storage/memo';
import { onlyOne } from './storage/only-one';
import { Settled } from './storage/settled';
import { here } from './system/here';
import type { Elsewhere, Folders, Tortoises } from './system/system';
import { KeptProgram } from './terminals/kept-program';
import { Place } from './terminals/place';
import type { Told } from './told';
import { inWords } from './version';
import { forgetTheAccount } from './window/browser';
import { type OpenSettings, openSettings } from './window/open-settings';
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

interface OpenDesk {
  readonly keeper: DeskKeeper;
  /** Answers what a page asks about the files of this computer. */
  readonly answer: ReturnType<typeof answersFrom>;
  readonly errands: Errands;
  /** For the agents that run here. */
  readonly door: Door;
  readonly letter: () => DeskLetter;
  readonly board: () => BoardLetter;
  /** Those who were running when it was left. */
  readonly running: readonly Address[];
  /** The files of the workflows are looked at from now on, and it is read what was called done in all the time before. In the end that is much, and nobody waits for it. */
  readonly begin: () => void;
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
function filesAround({ keeper, conversations, drafts, models, flows, data }: { readonly keeper: DeskKeeper; readonly conversations: Conversations; readonly drafts: Drafts; readonly models: Models; readonly flows: WorkflowFiles; readonly data: string }, { env: given, home, agents, programs, tortoises }: UpOptions, { tell, journal }: Told): Pick<OpenDesk, 'answer' | 'errands'> & { readonly works: Works; readonly reach: Reach } {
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
    workflow: async ({ id }) => await flows.textOf(id),
    done: async (asked) => await Promise.resolve(doneIn(keeper.desk, asked, Date.now())),
    folders: async ({ paths }) => ({ folders: await Promise.all(paths.map(async (folder) => await listing.list(folder))) }),
    names: async ({ folders }) => ({ folders: await allNames(folders, { git, reach, keepers: new Keepers(home) }) }),
  }) };
}

/** The desk as it was left, and everything it needs to start its terminals. `doorAt` tells where their agents find its door. */
async function openDesk(options: UpOptions, data: string, { journal, complain, tell }: Told, { begin, doorAt }: Pick<OpenSettings, 'begin'> & { readonly doorAt: () => string }): Promise<OpenDesk> {
  const { env: given, agents, version, windowsBuild, folder, machineName, keeperFile } = options;
  const env = ownEnvironment(given);
  const models: Models = new Models({ agents, around: { env, find: lookIn(env) }, folder: data });
  const around = { env, find: lookIn(env), known: (kind: string) => models.known(kind) };
  const views = await viewsOf(agents, around.find);
  const file = new DeskFile(data, machineName);
  const { desk: left, running, putAside, copied } = file.read(Date.now());
  if (putAside !== null) complain(`The list of terminals could not be read. It was put aside: ${putAside}`);
  if (copied !== null) complain(`Something about the board could not be read, so a card may stand in no workflow now or be gone. The terminals are all there. ${'to' in copied ? `This is how it was written down: ${copied.to}` : `No copy could be made of how it was written down: ${copied.refused}`}`);
  // They are on the desk from the first moment. Nobody is running yet, so nothing may be written down before those who were are started again.
  const files = new WorkflowFiles(data);
  const desk = withLanes(left, await files.look());

  const memo = new Memo('The list of terminals', file, complain);
  const doneFiles = new DoneFiles({ folder: data, at: (number) => ({ machine: left.machine.id, number }), journal: (line) => { journal.write(line); } });
  const done = new Memo('What is done', doneFiles, complain);
  // First what has gone from the board, and then the board without it: nothing is lost when the power fails between the two.
  const settled = new Settled(desk, (now) => { done.write(boardOf(now).done); memo.write(now); });
  const conversations = new Conversations(data, complain);
  const linesFor = changes(desk);
  const isOther = boardChanges();
  let was = desk;
  const tellWords = whenOthers<readonly WordsView[]>((words) => { tell({ kind: 'words', words }); });
  const letter = (): DeskLetter => deskLetter(keeper.desk, { now: Date.now(), version, system: here.name, windowsBuild, folder, agents: views });
  const board = (): BoardLetter => boardLetter(keeper.desk, Date.now());
  const keeper = new DeskKeeper(desk, {
    agents,
    prepare: async (agent, terminal, hasDoor) => await prepare(agent, terminal, around, door.wayFor(terminal.address, hasDoor)),
    cannotStart: async (agent, wanted) => await cannotStart(agent, wanted, around),
    isLost: (now, deed) => isLost(now, deed, { agents, env }),
    place: (size, tells, whose) => new Place({ size, windowsBuild, ...tells, named: (words) => { void works.hear(whose, words); }, start: (program, born, hears) => new KeptProgram(keeperFile, program, born, hears) }),
    conversations,
    save: (now) => { settled.write(now); },
    keepWorkflows: (before, after) => {
      const why = files.keep(before, after);
      if (why !== null) workflows.lookNow();
      return why;
    },
    throwAway: async (before, after) => await files.takeAway(before, after, async (gone) => await here.recycle(gone, env)),
    changed: (now, words) => {
      for (const line of linesFor(now)) journal.write(line);
      for (const begun of newlyBegun(was, now)) begin(begun);
      was = now;
      works.changed(now);
      if (isOther(now)) tell(board());
      tell(letter());
      tellWords(words);
      door.changed();
    },
  });
  const { works, reach, answer, errands } = filesAround({ keeper, conversations, drafts: new Drafts(data, complain), models, flows: files, data }, options, { journal, complain, tell });
  const door: Door = new Door({
    keeper, url: doorAt, version: version.number, agents: () => views.filter(({ found }) => found).map(({ kind }) => kind),
    withWhat: new WithWhat({ agents, env, models }), looksAt: async (wanted) => await reach.allows(wanted), journal: (line) => { journal.write(line); },
  });
  const workflows = new Workflows(files, (lanes) => { keeper.lay(lanes); });
  const start = (): void => { workflows.begin(); keeper.recall(doneFiles.read()); };
  const end = (): void => { for (const one of [workflows, settled, memo, done, conversations]) one.end(); };
  return { keeper, letter, board, running, begin: start, answer, errands, door, end };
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
  const { keeper, letter, board, running, begin, answer, errands, door, end: endOfDesk } = await openDesk(options, data, told, { begin: settings.begin, doorAt: () => link.agents });
  const key = randomBytes(KEY_BYTES).toString('hex');
  const link = new LocalLink(readPage(options.pageFolder), key, (visitor) => {
    visitors.set(visitor.id, visitor);
    visitor.onLeave(() => {
      visitors.delete(visitor.id);
      if (visitors.size === 0) window.left();
      journal.write('a page has gone');
    });
    serve(visitor, { keeper, letter, board }, { settings, folders: options.folders, answer, errands: () => ({ kind: 'errands', errands: errands.now }) });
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
  begin();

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
