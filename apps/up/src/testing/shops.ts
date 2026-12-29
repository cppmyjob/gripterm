import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Made-up repositories for the tests, each with a server that lies beside it.
 *
 * To start a program is slow on a busy computer, and these tests need many repositories. So
 * they are copied and written by hand wherever git itself is not what is tried.
 */
const SECOND = 1000;
const MINUTE = 60_000;
/** So many signs has the number of a commit. */
const LONG = 40;
/** Nobody's own settings, name or keys. */
export const NOBODY = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'a@example.com' } as Record<string, string>;
const CONFIG = '[core]\n\trepositoryformatversion = 0\n\tfilemode = false\n\tsymlinks = false\n\tignorecase = true\n';

let root = '';
/** By which the commits are dated. Every one is a minute younger than the one before. */
let clock = Date.parse('2026-01-02T03:04:00Z');
export const now = (): number => clock;
export const wait = (ms: number): void => { clock += ms; };

export const at = (way: string): string => path.join(root, way);
function ask(folder: string, args: readonly string[], input = ''): string {
  const time = `${clock / SECOND} +0000`;
  return execFileSync('git', args, { cwd: at(folder), env: { ...NOBODY, GIT_AUTHOR_DATE: time, GIT_COMMITTER_DATE: time }, input, stdio: 'pipe', windowsHide: true }).toString().trim();
}
export const run = (folder: string, ...args: readonly string[]): string => ask(folder, args);

/** Where a repository keeps its own things. A server has nothing else. */
const inside = (folder: string): string => (existsSync(at(`${folder}/.git`)) ? at(`${folder}/.git`) : at(folder));

/** A branch gets one more commit, which changes no file. Without a title it only stands somewhere else from then on. */
interface Step {
  /** The whole name of the branch, here or as a server has it. */
  readonly on: string;
  readonly title?: string;
  /** When it is not the last one of that branch. */
  readonly from?: string;
  readonly merge?: string;
}
/** Any number of them by one git. */
export function build(folder: string, steps: readonly Step[]): void {
  const stream = steps.map(({ on, title, from, merge }) => {
    const parents = `${from === undefined ? '' : `from ${from}\n`}${merge === undefined ? '' : `merge ${merge}\n`}\n`;
    if (title === undefined) return `reset ${on}\n${parents}`;
    wait(MINUTE);
    const who = `Ann <a@example.com> ${clock / SECOND} +0000`;
    return `commit ${on}\nauthor ${who}\ncommitter ${who}\ndata ${Buffer.byteLength(title)}\n${title}\n${parents}`;
  });
  ask(folder, ['fast-import', '--quiet'], stream.join(''));
}
const write = (folder: string, ref: string, titles: readonly string[]): void => {
  const isThere = existsSync(path.join(inside(folder), ref));
  build(folder, titles.map((title, place) => ({ on: ref, title, ...place === 0 && isThere ? { from: `${ref}^0` } : {} })));
};

/** The number of the commit where a branch stands. */
export const numberOf = (folder: string, ref: string): string => readFileSync(path.join(inside(folder), ref), 'utf8').trim();
/** From now on it stands at this commit. */
export function point(folder: string, ref: string, number: string): void {
  const file = path.join(inside(folder), ref);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${number}\n`);
}
/** What is in the folder: this branch, or without one a commit by its number. The files are the same everywhere here. */
export const goTo = (folder: string, where: string): void => { writeFileSync(path.join(inside(folder), 'HEAD'), where.startsWith('refs/') ? `ref: ${where}\n` : `${where}\n`); };
/** As a person may write it into the settings. */
export const set = (folder: string, section: string, ...lines: readonly string[]): void => { appendFileSync(path.join(inside(folder), 'config'), `[${section}]\n${lines.map((line) => `\t${line}\n`).join('')}`); };
/** What git writes down after a fetch. */
export const fetched = (folder: string, branch: string, address: string): void => { writeFileSync(path.join(inside(folder), 'FETCH_HEAD'), `${'1'.repeat(LONG)}\t\tbranch '${branch}' of ${address}\n`); };
/** The branch that is there, by the name git has for it; null without one, and in a second folder of a repository, where only git knows. */
function refOf(folder: string): string | null {
  const said = statSync(inside(folder)).isDirectory() ? readFileSync(path.join(inside(folder), 'HEAD'), 'utf8') : '';
  return /^ref: (.+)$/mu.exec(said)?.[1] ?? null;
}
/** Where a repository stands, as `git status` would tell it. */
export function standsAt(folder: string): { readonly branch: string | null; readonly head: string | null } {
  const ref = refOf(folder);
  const file = at(`${folder}/.git/${ref}`);
  const tell = (...args: readonly string[]): string | null => { try { return run(folder, ...args); } catch { return null; } };
  return ref === null
    ? { branch: tell('symbolic-ref', '-q', '--short', 'HEAD'), head: tell('rev-parse', '-q', '--verify', 'HEAD') }
    : { branch: ref.replace('refs/heads/', ''), head: existsSync(file) ? readFileSync(file, 'utf8').trim() : null };
}

export function commit(folder: string, ...titles: readonly string[]): void {
  const ref = refOf(folder);
  if (ref !== null) { write(folder, ref, titles); return; }
  // Without a branch, or in a second folder of a repository, only git knows where that is.
  for (const title of titles) {
    wait(MINUTE);
    run(folder, 'commit', '-q', '--allow-empty', '-m', title);
  }
}

/** A commit that writes files. */
export function save(folder: string, title: string, files: Readonly<Record<string, string>>): void {
  for (const [name, text] of Object.entries(files)) writeFileSync(at(`${folder}/${name}`), text);
  run(folder, 'add', '-A');
  wait(MINUTE);
  run(folder, 'commit', '-q', '-m', title);
}

/** An empty repository. A server has no files of its own. */
export function begin(folder: string, kind: 'folder' | 'server' = 'folder'): void {
  const place = at(kind === 'server' ? folder : `${folder}/.git`);
  for (const part of ['objects/info', 'objects/pack', 'refs/heads', 'refs/tags']) mkdirSync(path.join(place, part), { recursive: true });
  writeFileSync(path.join(place, 'HEAD'), 'ref: refs/heads/main\n');
  writeFileSync(path.join(place, 'config'), `${CONFIG}\tbare = ${kind === 'server'}\n${kind === 'server' ? '' : '\tlogallrefupdates = true\n'}`);
}
const clear = (folder: string): void => { rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };

/** A server with one branch of two commits, and a copy of it. Each test has a pair of its own. */
export function copy(name: string): void {
  for (const part of ['-server', '']) cpSync(at(`first${part}`), at(`${name}${part}`), { recursive: true });
  const config = at(`${name}/.git/config`);
  writeFileSync(config, readFileSync(config, 'utf8').replace('first-server', `${name}-server`));
}
/** The server gets everything this folder has, and its branch stands where ours does. */
export function give(name: string, branch = 'main'): void {
  cpSync(at(`${name}/.git/objects`), at(`${name}-server/objects`), { recursive: true, force: false, errorOnExist: false });
  point(`${name}-server`, `refs/heads/${branch}`, numberOf(name, `refs/heads/${branch}`));
}
/** A folder with two files, and a server where somebody has changed them, or others. */
export function changed(name: string, theirs: Readonly<Record<string, string>>): void {
  copy(name);
  save(name, 'files', { 'a.txt': 'one\n', 'b.txt': 'one\n' });
  const before = numberOf(name, 'refs/heads/main');
  save(name, 'theirs', theirs);
  give(name);
  run(name, 'reset', '-q', '--hard', before);
}
/** Somebody else sends something to that server. */
export const others = (name: string, branch: string, ...titles: readonly string[]): void => { write(`${name}-server`, `refs/heads/${branch}`, titles); };

export function openShops(): void {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-shops-')));
  begin('first-server', 'server');
  begin('first');
  run('first', 'remote', 'add', 'origin', at('first-server'));
  commit('first', 'one', 'two');
  run('first', 'push', '-q', '-u', 'origin', 'main');
}
export function closeShops(): void {
  clear(root);
}
