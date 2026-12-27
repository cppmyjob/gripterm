import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PAGE } from '../map.ts';
import { ROOT } from '../memory.ts';
import { CLEAN_ENV, type Run, complaintsOf, includePage, pageTests, plainTests } from '../tools.ts';
import { type Change, git } from './change.ts';
import { newCases } from './new-cases.ts';
import { sameName } from './test-cases.ts';

const SHADOW = path.join(ROOT, '.harness', 'shadow');

interface Report {
  readonly testResults: readonly { readonly name: string; readonly status: string; readonly assertionResults: readonly { readonly ancestorTitles: readonly string[]; readonly title: string; readonly status: string }[] }[];
}

interface Outcome {
  readonly file: string;
  readonly name: string;
  readonly failed: boolean;
}

function inShadow(command: string, args: readonly string[], shell = false): void {
  execFileSync(command, args, { cwd: SHADOW, env: CLEAN_ENV, stdio: 'pipe', windowsHide: true, shell });
}

/** The code of the last commit, beside the working folder. Kept between commits, so only the first one is slow. */
function prepareShadow(): void {
  const head = git('rev-parse', 'HEAD').trim();
  if (!existsSync(SHADOW)) execFileSync('git', ['worktree', 'add', '--detach', SHADOW, head], { cwd: ROOT, env: CLEAN_ENV, stdio: 'pipe' });
  inShadow('git', ['checkout', '-q', '-f', '--detach', head]);
  inShadow('git', ['clean', '-fdq']);
  const lock = readFileSync(path.join(SHADOW, 'pnpm-lock.yaml'), 'utf8');
  const stamp = path.join(SHADOW, 'node_modules', '.installed-for');
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === lock) return;
  inShadow('pnpm', ['install', '--offline', '--frozen-lockfile', '--ignore-scripts', '--reporter=silent'], true);
  writeFileSync(stamp, lock);
}

const reportOf = (name: string): string => path.join(SHADOW, '.harness', name);

async function outcomes(run: Run, output: string): Promise<readonly Outcome[]> {
  rmSync(output, { force: true });
  await complaintsOf(run, SHADOW);
  // No report: the new tests do not even build against the old code, and that is a failure of every one of them.
  if (!existsSync(output)) return [];
  const report = JSON.parse(readFileSync(output, 'utf8')) as Report;
  return report.testResults.flatMap((module) => module.assertionResults.map((test) => ({
    file: path.relative(SHADOW, module.name).split(path.sep).join('/'),
    name: [...test.ancestorTitles, test.title].join(' > '),
    failed: test.status === 'failed',
  })));
}

/**
 * A new or changed test has to fail on the code of the last commit.
 *
 * A test that passes there proves nothing about this commit: it is empty, it
 * was bent to fit, or it describes what already worked and belongs in a commit
 * of its own.
 */
export async function redProof(change: Change): Promise<readonly string[]> {
  const claims = change.product.length === 0 ? [] : newCases(change);
  if (claims.length === 0) return [];
  prepareShadow();
  for (const file of change.tests) {
    mkdirSync(path.dirname(path.join(SHADOW, file)), { recursive: true });
    cpSync(path.join(ROOT, file), path.join(SHADOW, file));
  }
  const ofPage = change.tests.filter((file) => file.startsWith(`${PAGE}/`));
  const plain = change.tests.filter((file) => !ofPage.includes(file));
  const [output, outputOfPage] = [reportOf('proof.json'), reportOf('proof-page.json')];
  const ran = (await Promise.all([
    plain.length === 0 ? [] : outcomes(plainTests('run', ...plain, '--reporter=json', `--outputFile=${output}`), output),
    ofPage.length === 0 ? [] : outcomes(pageTests(...includePage(ofPage), '--reporters=json', `--output-file=${outputOfPage}`), outputOfPage),
  ])).flat();
  // A table is one test with many rows: one row that fails is proof enough.
  const empty = claims.filter((claim) => {
    const rows = ran.filter((test) => test.file === claim.file && sameName(claim.name, test.name));
    return rows.length > 0 && !rows.some((row) => row.failed);
  });
  return empty.map((claim) => `${claim.file}: "${claim.name}" passes without this change, so it proves nothing about it`);
}
