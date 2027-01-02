import { randomBytes } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { type Address, type Agent, newlyBegun, withLanes } from '@gripterm/core';
import { type AgentView, type BoardLetter, type DeskLetter, type ProgramLetter, type Version, type WordsView, boardLetter, deskLetter, doneIn, taskOn } from '@gripterm/protocol';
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
import { givesAway } from './files/give-away';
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
import { Themes } from './look/themes';
import { type FullEnv, ownEnvironment } from './programs/environment';
import { type Found, findProgram } from './programs/find-program';
import { layAdditions } from './programs/additions';
import { earlier } from './programs/earlier';
import { Models } from './programs/models';
import { cannotStart, prepare } from './programs/prepare';
import { Conversations } from './storage/conversations';
import { Drafts } from './storage/drafts';
import { KeptDesk } from './storage/kept-desk';
import { Remarks } from './storage/remarks';
import { dataFolder } from './storage/data-folder';
import { onlyOne } from './storage/only-one';
import { here } from './system/here';
import type { Elsewhere, Folders, Tortoises } from './system/system';
import { KeptProgram } from './terminals/kept-program';
import { Place } from './terminals/place';
import { type Told, Troubles } from './told';
import { inWords } from './version';
import { forgetTheAccount } from './window/browser';
import { type OpenSettings, openSettings } from './window/open-settings';
import { type AppWindow, type Stands, WindowKeeper } from './window/window-keeper';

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
  /** The additions to the programs of agents, one folder for each. */
  readonly modsFolder: string;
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
  /** What a page hears when it comes, beside the desk and the board. */
  readonly also: () => readonly ProgramLetter[];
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
function filesAround({ keeper, conversations, drafts, remark, models, themes, flows, data }: { readonly keeper: DeskKeeper; readonly conversations: Conversations; readonly drafts: Drafts; readonly remark: Knows['remark']; readonly models: Models; readonly themes: Themes; readonly flows: WorkflowFiles; readonly data: string }, { env: given, home, agents, programs, tortoises, folders: chooser }: UpOptions, { tell, journal }: Told): Pick<OpenDesk, 'answer' | 'errands'> & { readonly works: Works; readonly reach: Reach } {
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
    remark, models: async (asked) => await models.models(asked),
    workflow: async ({ id }) => await flows.textOf(id),
    ...themes.knows, ...givesAway({ home, choose: async (near) => await chooser.ask(near, true), theme: async (theme) => await themes.textOf(theme), workflow: async (id) => await flows.textOf(id) }),
    done: async (asked) => await Promise.resolve(doneIn(keeper.desk, asked, Date.now())),
    task: async ({ number }) => await Promise.resolve(taskOn(keeper.desk, number)),
    folders: async ({ paths }) => ({ folders: await Promise.all(paths.map(async (folder) => await listing.list(folder))) }),
    names: async ({ folders }) => ({ folders: await allNames(folders, { git, reach, keepers: new Keepers(home) }) }),
  }) };
}

/** The desk as it was left, and everything it needs to start its terminals. `doorAt` tells where their agents find its door. */
async function openDesk(options: UpOptions, data: string, { journal, complain, tell }: Told, { begin, doorAt, themes }: Pick<OpenSettings, 'begin'> & { readonly doorAt: () => string; readonly themes: Themes }): Promise<OpenDesk> {
  const { env: given, agents, version, windowsBuild, folder, machineName, keeperFile, modsFolder } = options;
  const env = ownEnvironment(given);
  const models: Models = new Models({ agents, around: { env, find: lookIn(env) }, folder: data });
  const additions = layAdditions(modsFolder, data, journal);
  const around = { env, find: lookIn(env), known: (kind: string) => models.known(kind), paper: () => themes.paper, addition: (kind: string) => additions.get(kind) ?? null };
  const views = await viewsOf(agents, around.find);
  const kept = new KeptDesk({ folder: data, machineName, journal, complain });
  // They are on the desk from the first moment. Nobody is running yet, so nothing may be written down before those who were are started again.
  const files = new WorkflowFiles(data);
  const desk = withLanes(kept.desk, await files.look());

  const [conversations, remarks, drafts] = [new Conversations(data, complain), new Remarks(data, complain), new Drafts(data, complain)];
  const remarksLetter = (): ProgramLetter => ({ kind: 'remarks', files: remarks.all });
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
    place: (size, tells, whose) => new Place({ size, windowsBuild, look: themes, ...tells, named: (words) => { void works.hear(whose, words); }, start: (program, born, hears) => new KeptProgram(keeperFile, program, born, hears) }),
    conversations,
    save: (now) => { kept.write(now); },
    haveLeft: (sent) => { remarks.drop(sent); tell(remarksLetter()); },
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
  const { works, reach, answer, errands } = filesAround({ keeper, conversations, drafts, remark: async ({ path: file, remarks: all }) => { remarks.become({ path: file, remarks: all }); tell(remarksLetter()); return await Promise.resolve({}); }, models, themes, flows: files, data }, options, { journal, complain, tell });
  const door: Door = new Door({
    keeper, url: doorAt, version: version.number, agents: () => views.filter(({ found }) => found).map(({ kind }) => kind),
    withWhat: new WithWhat({ agents, env, models }), looksAt: async (wanted) => await reach.allows(wanted), journal: (line) => { journal.write(line); }, brings: (kind) => additions.has(kind),
  });
  const workflows = new Workflows(files, (lanes) => { keeper.lay(lanes); });
  const start = (): void => { workflows.begin(); themes.begin(); keeper.recall(kept.done()); };
  const end = (): void => { for (const one of [workflows, themes, kept, conversations, remarks, drafts]) one.end(); };
  return { keeper, letter, board, running: kept.running, begin: start, also: () => [{ kind: 'errands', errands: errands.now }, remarksLetter()], answer, errands, door, end };
}

/** The window of the one that runs already stands before the person, or does so now: they have just started this one, and so it may bring it there. */
const isInFront = async (stands: Stands, env: UpOptions['env']): Promise<boolean> => (typeof stands === 'number' ? await here.toFront(stands, ownEnvironment(env)) : stands);

/**
 * The whole program: the list from the disk, the door for the page, the window and
 * the terminals. Ends with the window, and answers with the code for the system.
 */
export async function up(options: UpOptions): Promise<number> {
  const data = dataFolder(options.env, options.home);
  const journal = new Journal(data);
  const visitors = new Map<string, Visitor>();
  const tell = (letter: ProgramLetter): void => { for (const visitor of visitors.values()) visitor.send(letter); };
  const troubles = new Troubles({ say: options.say, journal, tell, isSomebodyThere: () => visitors.size > 0 });
  const told: Told = { journal, tell, complain: (words) => { troubles.tell(words); } };
  let showItself: (() => Promise<Stands>) | null = null;
  const one = await onlyOne(data, (): Promise<Stands> | undefined => showItself?.(), async (stands) => { if (!await isInFront(stands, options.env)) options.say('Gripterm is open already, or it is being updated.'); });
  if (one === null) return 0;

  const settings = openSettings(data, told);
  const themes = await Themes.open({ data, chosen: settings.theme, choose: settings.chooseTheme, changed: told.tell, toTheBin: async (file) => await here.recycle(file, ownEnvironment(options.env)) });
  const { keeper, letter, board, running, begin, also, answer, errands, door, end: endOfDesk } = await openDesk(options, data, told, { begin: settings.begin, doorAt: () => link.agents, themes });
  const key = randomBytes(KEY_BYTES).toString('hex');
  const link = new LocalLink({ ...readPage(options.pageFolder), dressed: (html) => themes.dressed(html) }, key, (visitor) => {
    visitors.set(visitor.id, visitor);
    visitor.onLeave(() => {
      visitors.delete(visitor.id);
      if (visitors.size === 0) window.left();
      journal.write('a page has gone');
    });
    serve(visitor, { keeper, letter, board }, { settings: { ...settings, chooseTheme: (theme) => { themes.choose(theme); } }, look: () => themes.letter, folders: options.folders, answer, also: () => [...also(), ...troubles.unheard()] });
    window.connected();
  }, (request, response) => { door.hear(request, response); });
  await link.open();

  const { promise: ended, resolve: end } = Promise.withResolvers<number>();
  const window = new WindowKeeper({
    open: () => {
      journal.write('the window opens');
      return options.openWindow(`${link.address}/#${key}`, data);
    },
    closed: () => { journal.write('the window is closed'); end(0); },
    failed: (why) => { told.complain(why); end(1); },
  });
  showItself = async () => await window.comes(visitors.size > 0);
  options.onStop((code, why) => {
    if (why !== undefined) told.complain(`Gripterm has to stop: ${why}`);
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
  door.close();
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
