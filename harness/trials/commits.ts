import { spawnSync } from 'node:child_process';
import { CLEAN_ENV } from '../tools.ts';
import { type Copy, copyOfLastCommit } from './clone.ts';
import { CASES, type Case } from './commit-cases.ts';

const MOST_SHOWN = 1500;

function attempt(copy: Copy, start: string, { name, want, message, change, late, settings = [] }: Case): readonly string[] {
  change(copy);
  copy.git('add', '-A');
  late?.(copy);
  const commit = spawnSync('git', [...settings, 'commit', '-q', '-m', message], { cwd: copy.folder, env: CLEAN_ENV, encoding: 'utf8', windowsHide: true });
  copy.git('reset', '-q', '--hard', start);
  copy.git('clean', '-fdq');
  const got = commit.status === 0 ? 'accepted' : 'refused';
  return got === want ? [] : [`${name}: ${got}, and it had to be ${want}\n${commit.stderr.slice(0, MOST_SHOWN)}`];
}

/** Ten commits, six of which break the rules. Each check takes seconds, so two copies share them. */
export function commitTrial(half: number): readonly string[] {
  const copy = copyOfLastCommit(`commits-${half}`);
  const start = copy.git('rev-parse', 'HEAD').trim();
  return CASES.filter((_, index) => index % 2 === half).flatMap((one) => attempt(copy, start, one));
}
