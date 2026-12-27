import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../memory.ts';
import { partOf } from '../map.ts';
import { isProduct, isTest } from '../tdd.ts';

/** A diff of a big move is long; git must not fall over it. */
const MOST_OUTPUT = 67_108_864;

export function git(...args: readonly string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: MOST_OUTPUT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
}

const lines = (text: string): readonly string[] => text.split('\n').filter((line) => line !== '');

/** What this commit is about to record. A rename counts as one file gone and another added. */
export interface Change {
  readonly present: readonly string[];
  readonly gone: readonly string[];
  readonly product: readonly string[];
  readonly tests: readonly string[];
  /** Files of the parts that differ from what is being committed: the checks would look at something else. */
  readonly leftOut: readonly string[];
}

export function stagedChange(): Change {
  const entries = lines(git('diff', '--cached', '--no-renames', '--name-status')).map((line) => line.split('\t'));
  const gone = entries.filter(([status]) => status === 'D').map(([, file]) => file ?? '');
  const present = entries.filter(([status]) => status !== 'D').map(([, file]) => file ?? '');
  const unstaged = [...lines(git('diff', '--name-only')), ...lines(git('ls-files', '--others', '--exclude-standard'))];
  return {
    present,
    gone,
    product: [...present, ...gone].filter(isProduct),
    tests: present.filter(isTest),
    leftOut: unstaged.filter((file) => partOf(file) !== null || /^(?:harness|tests)\//u.test(file)),
  };
}

/** The file as the last commit has it; null when it was not there. */
export function before(file: string): string | null {
  try {
    return git('show', `HEAD:${file}`);
  } catch {
    return null;
  }
}

export function now(file: string): string {
  const full = path.join(ROOT, file);
  return existsSync(full) ? readFileSync(full, 'utf8') : '';
}

/** Numbers of the lines this commit adds or rewrites. */
export function newLines(file: string): ReadonlySet<number> {
  const found = new Set<number>();
  for (const [, from, count] of git('diff', '--cached', '--no-renames', '-U0', '--', file).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gmu)) {
    for (let line = 0; line < Number(count ?? 1); line += 1) found.add(Number(from) + line);
  }
  return found;
}
