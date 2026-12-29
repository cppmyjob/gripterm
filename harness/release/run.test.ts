import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CLEAN_ENV } from '../tools.ts';

/** Two small repositories: a whole one, and a copy with one commit, as GitHub makes it. */
const root = mkdtempSync(path.join(tmpdir(), 'gripterm-release-'));
const whole = path.join(root, 'whole');
const single = path.join(root, 'single');
const bin = path.join(root, 'bin');
const ADDRESS = 'https://github.com/cppmyjob/gripterm';
const commits: string[] = [];
/** The last commit of a branch the program has not come to yet. */
let without = '';
/** The real npm takes seconds, and tests/package.test.ts has it make the real file. This one only says the name. */
const PATH = Object.keys(CLEAN_ENV).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH';
const ENV = { ...CLEAN_ENV, [PATH]: `${bin}${path.delimiter}${CLEAN_ENV[PATH] ?? ''}`, GITHUB_OUTPUT: undefined };

const git = (folder: string, ...words: readonly string[]): string => execFileSync('git', ['-c', 'user.name=cpp', '-c', 'user.email=', ...words], { cwd: folder, env: CLEAN_ENV, encoding: 'utf8', stdio: 'pipe' }).trim();
function putPackage(folder: string): void {
  mkdirSync(path.join(folder, 'apps/up/dist/package'), { recursive: true });
  writeFileSync(path.join(folder, 'apps/up/dist/package/package.json'), JSON.stringify({ name: 'gripterm', version: '0.1.1', repository: { url: `git+${ADDRESS}.git` } }));
}
beforeAll(() => {
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'npm.cmd'), '@echo [{"filename":"gripterm-0.1.1.tgz"}]\r\n');
  mkdirSync(path.join(whole, 'apps/up'), { recursive: true });
  git(whole, 'init', '--quiet');
  git(whole, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  writeFileSync(path.join(whole, '.gitignore'), 'dist/\n*.tgz\n');
  git(whole, 'add', '-A');
  git(whole, 'commit', '--quiet', '-m', 'Another program');
  without = git(whole, 'rev-parse', 'HEAD');
  for (const version of ['0.1.0', '0.1.1']) {
    writeFileSync(path.join(whole, 'apps/up/package.json'), JSON.stringify({ version }));
    git(whole, 'add', '-A');
    git(whole, 'commit', '--quiet', '-m', version);
    commits.push(git(whole, 'rev-parse', 'HEAD'));
  }
  git(root, 'clone', '--quiet', '--depth=1', `file://${whole.replaceAll('\\', '/')}`, 'single');
  for (const folder of [whole, single]) putPackage(folder);
});
afterAll(() => { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

function pack(folder: string, before: string): { readonly code: number | null; readonly out: string; readonly complaints: string } {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(import.meta.dirname, 'run.ts'), 'pack', ADDRESS, before], { cwd: folder, env: ENV, encoding: 'utf8' });
  return { code: status, out: stdout, complaints: stderr };
}
const NEW_BRANCH = '0'.repeat(40);

describe('the file and what is said about it', () => {
  it.each([['a whole repository', whole], ['one commit, as on GitHub', single]])('in %s: a push that changes the number releases it, and nobody forgets the history for that', (_what, folder) => {
    const shallow = git(folder, 'rev-parse', '--is-shallow-repository');
    expect(pack(folder, commits[0] ?? '')).toMatchObject({ code: 0, out: 'file=gripterm-0.1.1.tgz\nreleases=true\n' });
    expect(git(folder, 'rev-parse', '--is-shallow-repository')).toBe(shallow);
  });

  it('a new branch releases nothing', () => {
    expect(pack(whole, NEW_BRANCH)).toMatchObject({ code: 0, out: 'file=gripterm-0.1.1.tgz\nreleases=false\n' });
  });

  it.each([['a whole repository', whole], ['one commit, as on GitHub', single]])('in %s: the push that brings the program into a branch releases nothing, for there was no number', (_what, folder) => {
    expect(pack(folder, without)).toMatchObject({ code: 0, out: 'file=gripterm-0.1.1.tgz\nreleases=false\n' });
  });

  it('a commit nobody can find is a failure, and not a push without a release: the version would never come out, and nobody would know', () => {
    expect(pack(single, 'f'.repeat(40)).code).not.toBe(0);
  });
});
