import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');
const HOME = path.join(ROOT, '.harness');
const MEMORY = 'memory.json';
const RUNS = /^runs\..+\.json$/u;
/** Enough of a hash to tell two texts apart, short enough to read. */
const HASH_LENGTH = 16;

/** What a test file answered the last time it ran, and which text of it answered. */
export interface LastRun {
  readonly red: readonly string[];
  readonly green: number;
  readonly hash: string;
}

export type Runs = Readonly<Record<string, LastRun>>;

export interface Memory {
  readonly runs: Runs;
  /** Why the code is being reshaped while every test is green; null outside a refactoring. */
  readonly refactoring: string | null;
  /** Rule files as they were when the owner said yes, by path. */
  readonly approved: Readonly<Record<string, string>>;
}

const EMPTY = { refactoring: null, approved: {} };

export function hashOf(file: string): string | null {
  const full = path.join(ROOT, file);
  return existsSync(full) ? createHash('sha256').update(readFileSync(full)).digest('hex').slice(0, HASH_LENGTH) : null;
}

function read(name: string): Record<string, unknown> {
  const file = path.join(HOME, name);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown> : {};
}

/** Whole or not at all: a guard may be reading at this very moment. */
function write(name: string, content: unknown): void {
  mkdirSync(HOME, { recursive: true });
  const scratch = path.join(HOME, `${name}.${process.pid}`);
  writeFileSync(scratch, JSON.stringify(content, null, 2));
  renameSync(scratch, path.join(HOME, name));
}

export function recall(): Memory {
  const runs = existsSync(HOME) ? readdirSync(HOME).filter((name) => RUNS.test(name)).map((name) => read(name) as Runs) : [];
  return { ...EMPTY, ...read(MEMORY), runs: Object.assign({}, ...runs) as Runs };
}

export function remember(change: Partial<Pick<Memory, 'approved' | 'refactoring'>>): void {
  const { refactoring, approved } = recall();
  write(MEMORY, { refactoring, approved, ...change });
}

/** Two test runners work side by side, so each has a file of its own and neither loses what the other found. */
export function rememberRuns(runner: string, runs: Runs): void {
  const name = `runs.${runner}.json`;
  const all = Object.entries({ ...read(name) as Runs, ...runs });
  write(name, Object.fromEntries(all.filter(([file]) => hashOf(file) !== null)));
}

/** A path as the repository names it: from the root, with forward slashes. Null when it lies outside. */
export function inRepository(file: string): string | null {
  const relative = path.relative(ROOT, path.resolve(ROOT, file)).split(path.sep).join('/');
  return relative.startsWith('..') || path.isAbsolute(relative) ? null : relative;
}
