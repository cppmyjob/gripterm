import { execFile } from 'node:child_process';

type Env = Readonly<Record<string, string | undefined>>;

/** A program that runs, as the Mac tells of it. */
export interface Process {
  readonly pid: number;
  readonly parent: number;
  /** Whoever has begun a group of its own is its first, and that one has its number. */
  readonly group: number;
  /** By the clock, to the second. */
  readonly bornAt: number;
}

const ROW = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S.*\S)\s*$/u;
const LONGEST_ANSWER = 16_777_216;

/** Every program of this computer; none when the Mac does not tell. */
export async function processes(env: Env): Promise<readonly Process[]> {
  // Its days have names, and they are to be the English ones.
  const said = await new Promise<string>((resolve) => { execFile('/bin/ps', ['-axo', 'pid=,ppid=,pgid=,lstart='], { env: { ...env, LC_ALL: 'C' }, maxBuffer: LONGEST_ANSWER }, (_error, printed) => { resolve(printed); }); });
  return said.split('\n').flatMap((row) => {
    const [, pid, parent, group, born = ''] = ROW.exec(row) ?? [];
    return pid === undefined ? [] : [{ pid: Number(pid), parent: Number(parent), group: Number(group), bornAt: Date.parse(born) }];
  });
}

/** Numbers are given again. Whoever is older than the first of a family does not belong to it. */
const SECOND = 1000;

/** Those of `known` who are there, whatever they have started, and everybody in a group that one of them has begun. */
export function familyOf(all: readonly Process[], known: ReadonlySet<number>, since: number): readonly number[] {
  const young = all.filter(({ bornAt }) => bornAt >= since - SECOND);
  const numbers = new Set(known);
  for (let before = -1; before !== numbers.size;) {
    before = numbers.size;
    for (const { pid, parent, group } of young) if (numbers.has(parent) || numbers.has(group)) numbers.add(pid);
  }
  return young.map(({ pid }) => pid).filter((pid) => numbers.has(pid));
}

/** Sends this to all of them. One may have gone meanwhile. */
export function tellAll(pids: readonly number[], signal: 'SIGHUP' | 'SIGKILL'): void {
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch {
      // It has gone by itself.
    }
  }
}

function isThere(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

/** A press of Ctrl+C in the console of Gripterm, or its end, reaches every process there. The keeper of a terminal waits for the word of the program all the same. */
export function stayUntilTold(): void {
  for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM'] as const) process.on(signal, () => undefined);
}

/** An agent puts its things away first. */
const GOODBYE_MS = 5000;
const LOOK_EVERY_MS = 100;

/**
 * On Windows a console takes everybody along who is in it. Here only those go who want to, and
 * a command an agent has left running has a group of its own and hears nothing. So the keeper
 * stays until all of them have gone, and ends those who have not after some seconds.
 */
export async function endConsole(pid: number, since: number, env: Env): Promise<void> {
  const family = familyOf(await processes(env), new Set([pid]), since);
  tellAll([-pid], 'SIGHUP');
  for (const from = Date.now(); Date.now() - from < GOODBYE_MS && family.some(isThere);) await new Promise((resolve) => { setTimeout(resolve, LOOK_EVERY_MS); });
  if (family.some(isThere)) tellAll(familyOf(await processes(env), new Set(family), since), 'SIGKILL');
}
