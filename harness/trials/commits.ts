import { spawnSync } from 'node:child_process';
import { CLEAN_ENV } from '../tools.ts';
import { type Copy, copyOfLastCommit } from './clone.ts';
import { CASES, type Case } from './commit-cases.ts';

/** A failed test is named at the end of what the check says, and before it there may be a lot. */
const MOST_SHOWN = 4000;

function attempt(copy: Copy, start: string, { name, want, message, change, late, settings = [] }: Case): readonly string[] {
  change(copy);
  copy.git('add', '-A');
  late?.(copy);
  const commit = spawnSync('git', [...settings, 'commit', '-q', '-m', message], { cwd: copy.folder, env: CLEAN_ENV, encoding: 'utf8', windowsHide: true });
  copy.git('reset', '-q', '--hard', start);
  copy.git('clean', '-fdq');
  const got = commit.status === 0 ? 'accepted' : 'refused';
  return got === want ? [] : [`${name}: ${got}, and it had to be ${want}\n${commit.stderr.slice(-MOST_SHOWN)}`];
}

/** Ten commits, six of which break the rules. */
export function commitTrial(): readonly string[] {
  const copy = copyOfLastCommit('commits');
  const start = copy.git('rev-parse', 'HEAD').trim();
  return CASES.flatMap((one) => attempt(copy, start, one));
}
