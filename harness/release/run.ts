import { execFileSync, execSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { releases, wrongAddress } from './package.ts';
import { publish } from './publish.ts';

/**
 * What the workflow on GitHub does with a version, in .github/workflows/check.yml:
 *
 *   node harness/release/run.ts pack <address of the repository> <commit before the push>
 *   node harness/release/run.ts publish <file>
 *
 * It stands on nothing that has to be installed: the job that may publish has no libraries.
 */
const PACKAGE = 'apps/up/dist/package';
const NUMBER = 'apps/up/package.json';
const REGISTRY = 'https://registry.npmjs.org/gripterm';
const NOT_HERE = 404;
/** A new branch has zeros before it, and a run that is no push has nothing. */
const NOTHING = /^0*$/u;

const versionIn = (text: string): string => (JSON.parse(text) as { readonly version: string }).version;

const git = (...words: readonly string[]): string => execFileSync('git', words, { encoding: 'utf8', stdio: 'pipe' });

/** The number of the version before the push, or null when there was none: the branch is new, or the program has only now come to it. When it cannot be found out this fails: a release that is left out must not look like a push without one. */
function numberBefore(commit: string): string | null {
  if (NOTHING.test(commit)) return null;
  // GitHub fetches one commit only, and there one more does no harm. A whole repository would forget its history with it.
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') git('fetch', '--quiet', '--depth=1', 'origin', commit);
  return git('ls-tree', '--name-only', commit, NUMBER) === '' ? null : versionIn(git('show', `${commit}:${NUMBER}`));
}

/** Makes the file, and tells the jobs after this one its name and whether it is a release. */
function pack(repository: string, before: string): string | null {
  const { version, repository: said } = JSON.parse(readFileSync(path.join(PACKAGE, 'package.json'), 'utf8')) as { readonly version: string; readonly repository?: { readonly url?: string } };
  const wrong = wrongAddress(said?.url, repository);
  if (wrong !== null) return wrong;
  const [{ filename }] = JSON.parse(execSync(`npm pack ./${PACKAGE} --json`, { encoding: 'utf8' })) as [{ readonly filename: string }];
  const outputs = `file=${filename}\nreleases=${releases(numberBefore(before), version)}\n`;
  process.stdout.write(outputs);
  if (process.env.GITHUB_OUTPUT !== undefined) appendFileSync(process.env.GITHUB_OUTPUT, outputs);
  return null;
}

async function give(file: string): Promise<string | null> {
  const version = /^gripterm-(\d+\.\d+\.\d+)\.tgz$/u.exec(path.basename(file))?.[1];
  if (version === undefined) return `This is no package of ours: ${file}`;
  const integrity = `sha512-${createHash('sha512').update(readFileSync(file)).digest('base64')}`;
  return await publish({ name: file, version, integrity }, {
    known: async () => {
      const answer = await fetch(REGISTRY);
      if (answer.status === NOT_HERE) return null;
      if (!answer.ok) throw new Error(`npm answers ${answer.status}`);
      return await answer.json() as Awaited<ReturnType<Parameters<typeof publish>[1]['known']>>;
    },
    give: async (name) => {
      const { status, stdout, stderr } = spawnSync('npm', ['publish', name], { encoding: 'utf8' });
      return await Promise.resolve({ ok: status === 0, said: `${stdout}${stderr}` });
    },
    pause: async (ms) => { await new Promise((resolve) => { setTimeout(resolve, ms); }); },
    say: (line) => { process.stdout.write(`${line}\n`); },
  });
}

const [what, ...words] = process.argv.slice(2);
const [first = '', second = ''] = words;
const wrong = what === 'publish' ? await give(first) : pack(first, second);
if (wrong !== null) {
  process.stderr.write(`${wrong}\n`);
  process.exitCode = 1;
}
