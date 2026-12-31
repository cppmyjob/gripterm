import { type IPty, spawn } from 'node-pty';
import type { Size } from '@gripterm/protocol';
import { keeps } from './system/keeps';
import type { FromKeeper, ToKeeper } from './terminals/keeper-messages';

/**
 * A process of its own for every terminal.
 *
 * The terminal library can bring down the process it lives in, and it has done so
 * to programs with dozens of agents inside. Here it can only bring down one
 * terminal. It is started by the program and lives no longer than the program.
 */
const TERMINAL = 'xterm-256color';
/** The first word comes after an eighth of a second, and on a very busy computer after some seconds. Less than the program waits before it takes a keeper away. */
const LONGEST_WAIT_MS = 10_000;

let pty: IPty | null = null;
/** The console has not said a word yet, so its program has not come to it. */
let isComing = false;
let isLeaving = false;
/** By the clock, when the program in the terminal was started. */
let since = 0;
keeps?.stayUntilTold();

/**
 * The console goes with this process, and Windows lets the programs in it say
 * goodbye first: up to five seconds. The library would kill them by their numbers,
 * and then an agent cannot put away what it has noted down about its start. The
 * next time it takes that for a crash and changes how it works for the person.
 */
const leave = (): void => { process.exit(0); };
/** The program has not come to its console in all that time. So it has nothing to put away yet, and it would not hear that the console goes: this one goes by its number, as long as nobody else can have that. */
function giveUp(): void {
  try {
    if (isComing && pty !== null) process.kill(pty.pid);
  } catch {
    // It has gone by itself.
  }
  leave();
}
/**
 * A console that goes before its program has come to it takes nobody along: the program
 * runs on without a terminal, and nobody knows of it.
 */
function stop(): void {
  if (isLeaving) return;
  if (keeps !== null && pty !== null) {
    isLeaving = true;
    void keeps.endConsole(pty.pid, since, process.env).finally(leave);
    return;
  }
  if (!isComing) { leave(); return; }
  isLeaving = true;
  setTimeout(giveUp, LONGEST_WAIT_MS);
}
const say = (message: FromKeeper, then: () => void = () => undefined): void => { process.send?.(message, then); };

function start({ program, size }: Extract<ToKeeper, { kind: 'start' }>): void {
  since = Date.now();
  try {
    pty = spawn(program.file, [...program.args], { name: TERMINAL, cols: size.cols, rows: size.rows, cwd: program.folder, env: program.env });
  } catch (error) {
    say({ kind: 'failed', why: error instanceof Error ? error.message : String(error) }, leave);
    return;
  }
  isComing = true;
  say({ kind: 'started', pid: pty.pid });
  pty.onData((text) => {
    isComing = false;
    if (!isLeaving) say({ kind: 'text', text });
    else if (keeps === null) leave();
  });
  pty.onExit(({ exitCode }) => {
    pty = null;
    // Whoever the program has left behind is still being waited for.
    if (keeps === null || !isLeaving) say({ kind: 'ended', code: exitCode }, leave);
  });
}

function resize(terminal: IPty, { cols, rows }: Size): void {
  try {
    terminal.resize(cols, rows);
  } catch {
    // It has just ended, and the library tells of that a second later.
  }
}

function order(terminal: IPty, message: Exclude<ToKeeper, { kind: 'start' | 'stop' }>): void {
  switch (message.kind) {
    case 'write': terminal.write(message.text); break;
    case 'size': resize(terminal, message.size); break;
    case 'pause': terminal.pause(); break;
    case 'resume': terminal.resume(); break;
  }
}

function hear(message: ToKeeper): void {
  if (message.kind === 'stop') stop();
  else if (message.kind === 'start') start(message);
  else if (pty !== null) order(pty, message);
}

process.on('message', hear);
process.on('disconnect', stop);
