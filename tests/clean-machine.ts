import assert from 'node:assert/strict';
import { exec, fork, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FromKeeper } from '../apps/up/src/terminals/keeper-messages';

/**
 * What a person meets who has just installed the package on a computer that knows
 * nothing of this repository. It runs on GitHub, on a clean Windows and on Macs with the oldest
 * Node we promise, so it uses no library:
 *
 *   node tests/clean-machine.ts <number of the version> <commit>
 */
const LOOK_EVERY_MS = 200;
const LONGEST_MS = 45_000;
const SCREEN = { cols: 80, rows: 24 };

const root = mkdtempSync(path.join(tmpdir(), 'gripterm-clean-'));
const data = path.join(root, 'data');

const answerTo = async (command: string): Promise<string> => await new Promise((resolve, reject) => {
  exec(command, { cwd: root }, (error, out) => { if (error === null) resolve(out.trim()); else reject(error); });
});

/** Waits until there is something, and says what was missing when there never is. */
async function until<Thing>(what: string, look: () => Promise<Thing | null>): Promise<Thing> {
  for (let waited = 0; waited < LONGEST_MS; waited += LOOK_EVERY_MS) {
    const found = await look().catch(() => null);
    if (found !== null) return found;
    await new Promise((resolve) => { setTimeout(resolve, LOOK_EVERY_MS); });
  }
  throw new Error(`${what}: nothing after ${LONGEST_MS} ms`);
}

async function saysItsVersion(number: string, commit: string): Promise<void> {
  const said = await answerTo('gripterm --version');
  const [, itsNumber, itsCommit = 'none'] = /^gripterm (\S+) \((\w+)\)$/u.exec(said) ?? [];
  assert.equal(itsNumber, number, said);
  assert.ok(commit.startsWith(itsCommit), `${said} was not built from ${commit}`);
}

/** The shell every Windows has, and the one of every Mac. */
const { ComSpec: ofWindows } = process.env;
const SHELL = ofWindows === undefined ? { file: '/bin/sh', args: ['-c', 'echo hello from a terminal'] } : { file: ofWindows, args: ['/c', 'echo hello from a terminal'] };

/** The keeper of the installed package, with that shell in the place of an agent. */
async function runsATerminal(): Promise<void> {
  const folder = path.join(await answerTo('npm root --global'), 'gripterm');
  const keeper = fork(path.join(folder, 'keeper.mjs'), { cwd: root, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  let screen = '';
  const code = new Promise((resolve, reject) => {
    keeper.on('message', (message: FromKeeper) => {
      if (message.kind === 'text') screen += message.text;
      if (message.kind === 'failed') reject(new Error(message.why));
      if (message.kind === 'ended') resolve(message.code);
    });
    keeper.once('exit', () => { reject(new Error('The keeper ended without a word.')); });
  });
  keeper.send({ kind: 'start', program: { ...SHELL, folder: root, env: process.env }, size: SCREEN });
  assert.equal(await code, 0);
  assert.match(screen, /hello from a terminal/u);
}

/** Says one thing to the browser and brings back the answer. */
async function ask(address: string, method: string, params: Readonly<Record<string, unknown>> = {}): Promise<unknown> {
  const socket = new WebSocket(address);
  try {
    return await new Promise((resolve, reject) => {
      socket.addEventListener('open', () => { socket.send(JSON.stringify({ id: 1, method, params })); });
      socket.addEventListener('message', ({ data: said }) => { resolve((JSON.parse(String(said)) as { readonly result?: unknown }).result); });
      socket.addEventListener('close', () => { resolve(null); });
      socket.addEventListener('error', () => { reject(new Error(`${method}: nobody answers`)); });
    });
  } finally {
    socket.close();
  }
}

/** The window opens, its page finds the program, and the program ends with the window. */
async function opensItsWindow(): Promise<void> {
  const env = { ...process.env, GRIPTERM_HOME: data, GRIPTERM_WINDOW_ARGS: '--headless=new --remote-debugging-port=0' };
  const program = spawn('gripterm up', { shell: true, cwd: root, env, stdio: 'inherit' });
  const ended = new Promise((resolve) => { program.once('exit', resolve); });
  const port = await until('the window', async () => await Promise.resolve(readFileSync(path.join(data, 'browser/DevToolsActivePort'), 'utf8').split('\n')[0] ?? null));
  const browser = async (what: string): Promise<unknown> => await (await fetch(`http://127.0.0.1:${port}/json/${what}`)).json();
  const page = await until('the page', async () => (await browser('list') as readonly { readonly type: string; readonly webSocketDebuggerUrl: string }[]).find(({ type }) => type === 'page') ?? null);
  // The form for the first terminal is there only when the program has told the page that there is none yet.
  await until('the form', async () => {
    const { result } = await ask(page.webSocketDebuggerUrl, 'Runtime.evaluate', { expression: 'document.querySelector("g-new-terminal form")?.innerText' }) as { readonly result: { readonly value?: string } };
    return result.value?.includes('Folder') === true ? result.value : null;
  });
  const { webSocketDebuggerUrl } = await browser('version') as { readonly webSocketDebuggerUrl: string };
  await ask(webSocketDebuggerUrl, 'Browser.close');
  assert.equal(await ended, 0);
}

const [number = '', commit = ''] = process.argv.slice(2);
try {
  for (const [what, step] of [
    ['it says its version', async (): Promise<void> => { await saysItsVersion(number, commit); }],
    ['a terminal of the package runs a program', runsATerminal],
    ['the window opens, and the program ends with it', opensItsWindow],
  ] as const) {
    await step();
    process.stdout.write(`ok  ${what}\n`);
  }
  // The browser may still write there. This computer is thrown away anyway.
  await until('the folder', async () => { rmSync(root, { recursive: true, force: true }); return await Promise.resolve(true); });
} catch (error) {
  const log = path.join(data, 'log.txt');
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n\nThe log of the program:\n${existsSync(log) ? readFileSync(log, 'utf8') : 'none'}\n`);
  process.exit(1);
}
