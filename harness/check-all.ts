import { existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './memory.ts';
import { type Run, complaintsOf, pageBuild, plainTests, timed } from './tools.ts';

/**
 * What has to pass before the owner is shown anything: pnpm check:all
 *
 * The commit check first. Then the whole program as a person uses it, with the
 * real agents behind it; then code spoiled on purpose, to see whether a test
 * notices; then the guards themselves, attacked in copies of the repository.
 */
const script = (...args: readonly string[]): Run => ({ folder: '.', args });

/** One after another: each needs what the one before it made. */
async function inTurn(...runs: readonly Run[]): Promise<readonly string[]> {
  for (const run of runs) {
    const complaint = await complaintsOf(run);
    if (complaint !== null) return [complaint];
  }
  return [];
}

async function wholeProgram(): Promise<readonly string[]> {
  // Said aloud: a check that is skipped in silence looks exactly like one that passed.
  if (!existsSync(path.join(ROOT, 'apps/up/build.mjs'))) return ['apps/up/build.mjs is not there: there is no program to try'];
  return await inTurn(pageBuild, { folder: 'apps/up', args: ['build.mjs'] }, plainTests('run', '--config', 'harness/whole.config.ts'));
}

const stages: readonly (readonly (readonly [string, () => Promise<readonly string[]>])[])[] = [
  [['the commit check', async () => await inTurn(script('harness/check.ts'))]],
  // The next three need the computer for themselves: side by side they starve each other and take no less time.
  [['the whole program with the real agents', wholeProgram]],
  [['spoiled code is noticed', async () => await inTurn(script('node_modules/@stryker-mutator/core/bin/stryker.js', 'run', 'harness/stryker.json'))]],
  [['an agent cannot get around the guards', async () => await inTurn(script('harness/trials/run.ts', 'agent'))]],
  [
    ['a commit cannot get around the check, first half', async () => await inTurn(script('harness/trials/run.ts', 'commits', '0'))],
    ['a commit cannot get around the check, second half', async () => await inTurn(script('harness/trials/run.ts', 'commits', '1'))],
  ],
];
for (const stage of stages) {
  const complaints = (await Promise.all(stage.map(async ([name, work]) => await timed(name, work)))).flat();
  if (complaints.length === 0) continue;
  process.stderr.write(`\n${complaints.join('\n')}\n`);
  process.exit(1);
}
