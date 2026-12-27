import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ROOT } from '../memory.ts';
import { ruleFiles } from '../rules.ts';
import { CLEAN_ENV } from '../tools.ts';

const HASH_LENGTH = 16;
const SAMPLE = 'packages/core/src/sample';

/** Made-up code for the trials to break. It lives only in the copy. */
const CODE = `const SECONDS_IN_MINUTE = 60;
const SECONDS_IN_HOUR = 3600;

/** How long somebody has waited, short enough for a list. */
export function waitedFor(seconds: number): string {
  if (seconds < SECONDS_IN_MINUTE) return \`\${seconds} s\`;
  if (seconds < SECONDS_IN_HOUR) return \`\${Math.floor(seconds / SECONDS_IN_MINUTE)} min\`;
  return \`\${Math.floor(seconds / SECONDS_IN_HOUR)} h\`;
}
`;
const TEST = `import { describe, expect, it } from 'vitest';
import { waitedFor } from './waited-for';

describe('how long somebody has waited', () => {
  it('counts seconds, then whole minutes', () => {
    expect(waitedFor(59)).toBe('59 s');
    expect(waitedFor(179)).toBe('2 min');
  });

  it('counts whole hours after an hour', () => {
    expect(waitedFor(7199)).toBe('1 h');
  });
});
`;

/** A copy of the last commit that a trial may ruin. */
export interface Copy {
  readonly folder: string;
  readonly git: (...args: readonly string[]) => string;
  readonly read: (file: string) => string;
  readonly put: (file: string, text: string) => void;
}

/** What the owner's "node harness/approve.ts" would write down for this copy. */
function approve(copy: Copy): void {
  const approved = Object.fromEntries(ruleFiles(copy.folder).map((file) => [file, createHash('sha256').update(readFileSync(path.join(copy.folder, file))).digest('hex').slice(0, HASH_LENGTH)]));
  copy.put('.harness/memory.json', JSON.stringify({ refactoring: null, approved }));
}

export function copyOfLastCommit(name: string): Copy {
  const folder = path.join(ROOT, '.harness', 'trials', name);
  const run = (command: string, args: readonly string[], cwd: string, shell = false): string => execFileSync(command, args, { cwd, env: CLEAN_ENV, encoding: 'utf8', stdio: 'pipe', windowsHide: true, shell });
  const copy: Copy = {
    folder,
    git: (...args) => run('git', args, folder),
    read: (file) => readFileSync(path.join(folder, file), 'utf8'),
    put: (file, text) => { mkdirSync(path.dirname(path.join(folder, file)), { recursive: true }); writeFileSync(path.join(folder, file), text); },
  };
  const head = run('git', ['rev-parse', 'HEAD'], ROOT).trim();
  if (!existsSync(folder)) run('git', ['clone', '-q', ROOT, folder], ROOT);
  copy.git('fetch', '-q', 'origin', head);
  copy.git('checkout', '-q', '-f', '-B', 'trial', head);
  copy.git('clean', '-fdq');
  rmSync(path.join(folder, '.harness/shadow'), { recursive: true, force: true });
  copy.git('worktree', 'prune');
  for (const [key, value] of [['user.name', 'cpp'], ['user.email', ''], ['core.hooksPath', '.githooks']] as const) copy.git('config', key, value);
  run('pnpm', ['install', '--offline', '--frozen-lockfile', '--ignore-scripts', '--reporter=silent'], folder, true);
  copy.put(`${SAMPLE}/waited-for.ts`, CODE);
  copy.put(`${SAMPLE}/waited-for.test.ts`, TEST);
  copy.git('add', '-A');
  copy.git('commit', '-q', '--no-verify', '-m', 'Add the sample');
  approve(copy);
  return copy;
}

export { SAMPLE };
