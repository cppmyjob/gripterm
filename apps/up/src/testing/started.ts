import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Address, Agent, Deed, Model } from '@gripterm/core';
import { type DeskLetter, type PageLetter, type ProgramLetter, type Question, readProgramLetter, writeLetter } from '@gripterm/protocol';
import { WebSocket } from 'ws';
import { type UpOptions, up } from '../up';
import type { Stands } from '../window/window-keeper';
import { clear } from './patience';
import { SILENT } from './silent';

/** Several checks may run beside each other, and then a terminal takes its time. */
const LONGEST_MS = 40_000;
const LOOK_EVERY_MS = 10;

/** A small program in the place of an agent: it writes its state into its title and answers every key. */
const SCRIPT = `const say = (state) => process.stdout.write('\\x1b]0;' + state + '\\x07');
process.stdin.setRawMode(true); process.stdout.write('hello ' + process.argv[1] + ' pid ' + process.pid + '. door ' + process.argv[2] + ' key ' + process.env[process.argv[3]] + '. effort ' + process.env.STAND_IN_EFFORT + '.'); say('idle');
process.stdin.on('data', (key) => { if (String(key) === 'q') process.exit(7); say('working'); process.stdout.write('got ' + key + '.'); });`;

/** The model it offers. Whoever has chosen it finds the effort in its first words. */
export const BIG: Model = { id: 'big', full: 'maker-big-5', title: 'Big', efforts: ['low', 'high'] };
const NOTHING = { model: null, effort: null };

export const STAND_IN: Agent = {
  kind: 'stand-in', title: 'Stand-in', mark: { letters: 'SI', ground: '#102030', ink: '#c0d0e0' }, command: 'node',
  launch: async ({ conversation, freshId }) => await Promise.resolve({
    args: ['-e', SCRIPT, conversation === null ? 'new' : `again ${conversation.id === 'c1'}`], env: {}, conversation: conversation?.id ?? (freshId === '' ? '' : 'c1'),
    follow: ({ onTitle }, tell) => {
      onTitle((title) => { if (title === 'idle' || title === 'working') tell({ kind: 'state', state: { kind: title } }); });
      return () => undefined;
    },
  }),
  ...SILENT,
  line: ({ rows }) => (rows.join('').includes('hello') ? '' : null),
  guarded: new Set(['model']),
  models: {
    all: async () => await Promise.resolve([BIG]), start: ({ effort }) => ({ args: [], env: { STAND_IN_EFFORT: effort } }),
    last: async () => await Promise.resolve(NOTHING), caller: async () => await Promise.resolve(NOTHING),
  },
  door: { args: ({ url, keyIn }) => [url, keyIn] },
  earlier: async ({ folder }) => await Promise.resolve([{ id: 'c1', called: `said in ${path.basename(folder)}`, isNamed: false, at: 0 }]),
};

interface TestWindow {
  readonly address: string;
  readonly end: (code: number) => void;
  closed: boolean;
  /** It may come before all others when somebody looks for it, or another program has to bring it there. */
  comes: Stands;
}

/** A page, as far as the program can tell. */
export interface TestPage {
  readonly heard: ProgramLetter[];
  readonly write: (letter: PageLetter) => void;
  readonly desk: () => DeskLetter | undefined;
  readonly screen: () => string;
  readonly ask: (deed: Deed) => Promise<Extract<ProgramLetter, { kind: 'answer' }>>;
  /** About files. */
  readonly question: (question: Question) => Promise<Extract<ProgramLetter, { kind: 'told' }>>;
  readonly leave: () => void;
}

/** Of the person of this test. It is there for one test. */
export let home = '';
export let windows: TestWindow[] = [];
export let said: string[] = [];
/** Where the window for folders was opened, and when it was closed. */
export let chooses: string[] = [];
/** What was opened in another program. */
export let opened: string[] = [];
export const stops: ((code: number, why?: string) => void)[] = [];
const pages: WebSocket[] = [];
const runs: Promise<number>[] = [];

export function begin(): void {
  // Windows may give it with a short name, and git answers with the long one.
  home = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-up-')));
  mkdirSync(path.join(home, 'page'));
  writeFileSync(path.join(home, 'page/index.html'), '<html></html>');
  // Its program is given an addition, and there is nothing in that.
  mkdirSync(path.join(home, 'mods/stand-in'), { recursive: true });
  windows = [];
  said = [];
  chooses = [];
  opened = [];
}

export async function finish(): Promise<void> {
  for (const page of pages.splice(0)) page.terminate();
  for (const stop of stops.splice(0)) stop(0);
  await Promise.all(runs.splice(0));
  await clear(home);
}

export async function start(over: Partial<UpOptions> = {}): Promise<number> {
  const run = up({
    env: { ...process.env, GRIPTERM_HOME: path.join(home, 'data') }, home, machineName: 'My computer', version: { number: '0.1.0', commit: 'abc1234' }, folder: home, windowsBuild: null, agents: [STAND_IN],
    keeperFile: fileURLToPath(new URL('raw-keeper.mjs', import.meta.url)), pageFolder: path.join(home, 'page'), modsFolder: path.join(home, 'mods'),
    openWindow: (address) => {
      const listeners: ((code: number) => void)[] = [];
      const window: TestWindow = { address, end: (code: number): void => { for (const listener of listeners) listener(code); }, closed: false, comes: false };
      windows.push(window);
      return { onEnd: (listener) => { listeners.push(listener); }, close: () => { window.closed = true; }, comes: async () => await Promise.resolve(window.comes) };
    },
    folders: { ask: async (near) => { chooses.push(near); return await Promise.resolve({ folder: `${near}/chosen`, refused: null }); }, close: () => { chooses.push('nobody'); } },
    tortoises: { nameFor: async (keeper) => await Promise.resolve(keeper === 'git' ? 'TortoiseGit' : null), login: async () => await Promise.resolve(null), open: async (keeper, folder) => { opened.push(`${keeper} ${folder}`); return await Promise.resolve({}); } },
    programs: { open: async ({ what, path: file }) => { opened.push(`${what} ${file}`); return await Promise.resolve({}); } },
    say: (line) => { said.push(line); },
    onStop: (stop) => { stops.push(stop); },
    ...over,
  });
  runs.push(run);
  return await run;
}

export async function until<Thing>(look: () => Thing | undefined, what: string): Promise<Thing> {
  for (const since = Date.now(); Date.now() - since < LONGEST_MS;) {
    const found = look();
    if (found !== undefined) return found;
    await new Promise((resolve) => { setTimeout(resolve, LOOK_EVERY_MS); });
  }
  throw new Error(`Nobody has seen ${what}.`);
}

export async function openPage(): Promise<TestPage> {
  const { origin, hash, port } = new URL((await until(() => windows.at(-1), 'a window')).address);
  const socket = new WebSocket(`ws://127.0.0.1:${port}/letters`, ['gripterm', hash.slice(1)], { origin });
  pages.push(socket);
  const heard: ProgramLetter[] = [];
  socket.on('message', (data) => { const reading = readProgramLetter((data as Buffer).toString()); if (reading.ok) heard.push(reading.letter); });
  await new Promise((resolve, reject) => { socket.once('open', resolve).once('error', reject); });
  const write = (letter: PageLetter): void => { socket.send(writeLetter(letter)); };
  let asked = 0;
  const answered = async <Kind extends 'answer' | 'told'>(kind: Kind, letter: (id: string) => PageLetter): Promise<Extract<ProgramLetter, { kind: Kind }>> => {
    asked += 1;
    const id = `${asked}`;
    write(letter(id));
    return await until(() => heard.find((one): one is Extract<ProgramLetter, { kind: Kind }> => one.kind === kind && 'id' in one && one.id === id), `the answer ${id}`);
  };
  return {
    heard, write,
    desk: () => heard.findLast((letter) => letter.kind === 'desk'),
    screen: () => heard.flatMap((letter) => (letter.kind === 'screen' && letter.part.kind !== 'size' ? [letter.part.text] : [])).join(''),
    ask: async (deed) => await answered('answer', (id) => ({ kind: 'command', id, deed })),
    question: async (question) => await answered('told', (id) => ({ kind: 'question', id, question })),
    leave: () => { socket.terminate(); },
  };
}

export const ROOM: PageLetter = { kind: 'room', size: { cols: 90, rows: 20 } };

export async function withOneTerminal(folder = home): Promise<{ readonly page: TestPage; readonly terminal: Address; readonly pid: number }> {
  const page = await openPage();
  page.write(ROOM);
  const answer = await page.ask({ kind: 'open', name: 'task', agent: 'stand-in', folder });
  const terminal = answer.opened ?? { machine: `nothing was opened: ${answer.refused}`, number: 0 };
  page.write({ kind: 'watch', terminal });
  return { page, terminal, pid: Number(await until(() => /pid (\d+)\./u.exec(page.screen())?.[1], 'the number of the program')) };
}
