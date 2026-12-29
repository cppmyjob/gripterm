import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import { clear } from './patience';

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
/** Nobody's own settings. And nobody tidies up: git would start two more programs for that after each commit. */
export const NO_SETTINGS = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '3', GIT_CONFIG_KEY_0: 'maintenance.auto', GIT_CONFIG_VALUE_0: 'false', GIT_CONFIG_KEY_1: 'gc.auto', GIT_CONFIG_VALUE_1: '0', GIT_CONFIG_KEY_2: 'receive.autogc', GIT_CONFIG_VALUE_2: 'false' };
/** Nor their name or keys. */
export const NOBODY = { ...process.env, ...NO_SETTINGS, GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'a@example.com' } as Record<string, string>;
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
/** The number of the commit where a branch stands. */
export const numberOf = (folder: string, ref: string): string => readFileSync(path.join(inside(folder), ref), 'utf8').trim();
/** From now on it stands at this commit. */
export function point(folder: string, ref: string, number: string): void {
  const file = path.join(inside(folder), ref);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${number}\n`);
}

/** Where git keeps something: under the number of what it is. */
const placeOf = (folder: string, id: string): string => path.join(inside(folder), 'objects', id.slice(0, 2), id.slice(2));
/** Gives something to a repository as git would, and says under which number. */
function keep(folder: string, kind: 'blob' | 'commit' | 'tree', body: Buffer | string): string {
  const text = Buffer.from(body);
  const whole = Buffer.concat([Buffer.from(`${kind} ${text.length}\0`), text]);
  const id = createHash('sha1').update(whole).digest('hex');
  mkdirSync(path.dirname(placeOf(folder, id)), { recursive: true });
  writeFileSync(placeOf(folder, id), deflateSync(whole));
  return id;
}
/** What a commit says of itself. Only git can read one that has come in a pack. */
function commitAt(folder: string, id: string): { readonly tree: string; readonly parent: string } {
  const text = existsSync(placeOf(folder, id)) ? inflateSync(readFileSync(placeOf(folder, id))).toString() : run(folder, 'cat-file', 'commit', id);
  return { tree: /tree (\w+)$/mu.exec(text)?.[1] ?? '', parent: /^parent (\w+)$/mu.exec(text)?.[1] ?? '' };
}
/** The number of a commit by the name of a branch, and by how many before it: `refs/heads/main~1`. */
function commitBy(folder: string, name: string): string {
  const [, ref = name, before = '0'] = /^(.+?)(?:\^0|~(\d+))?$/u.exec(name) ?? [];
  let id = numberOf(folder, ref);
  for (let left = Number(before); left > 0; left -= 1) id = commitAt(folder, id).parent;
  return id;
}
/** A minute has gone by. */
function keepCommit(folder: string, title: string, tree: string, parents: readonly string[]): string {
  wait(MINUTE);
  const who = `Ann <a@example.com> ${clock / SECOND} +0000`;
  return keep(folder, 'commit', `tree ${tree}\n${parents.map((id) => `parent ${id}\n`).join('')}author ${who}\ncommitter ${who}\n\n${title}\n`);
}
/** Any number of them. No git is started for that. */
export function build(folder: string, steps: readonly Step[]): void {
  for (const { on, title, from = existsSync(path.join(inside(folder), on)) ? on : undefined, merge } of steps) {
    const parents = [from, merge].filter((name) => name !== undefined).map((name) => commitBy(folder, name));
    const [first = ''] = parents;
    point(folder, on, title === undefined ? first : keepCommit(folder, title, first === '' ? keep(folder, 'tree', '') : commitAt(folder, first).tree, parents));
  }
}
const write = (folder: string, ref: string, titles: readonly string[]): void => { build(folder, titles.map((title) => ({ on: ref, title }))); };
/** A text, or the number of a commit when a repository of its own lies there. */
type Files = Readonly<Record<string, string | { readonly commit: string }>>;
/** A folder with these files and nothing else, as git keeps it. */
function keepFiles(folder: string, files: Files): string {
  const all = Object.entries(files).sort(([one], [other]) => Buffer.compare(Buffer.from(one), Buffer.from(other)));
  return keep(folder, 'tree', Buffer.concat(all.flatMap(([name, what]) => [Buffer.from(`${typeof what === 'string' ? '100644' : '160000'} ${name}\0`), Buffer.from(typeof what === 'string' ? keep(folder, 'blob', what) : what.commit, 'hex')])));
}
/** A branch gets one more commit, and has these files from then on. */
export function lay(folder: string, ref: string, title: string, all: Files): void {
  point(folder, ref, keepCommit(folder, title, keepFiles(folder, all), existsSync(path.join(inside(folder), ref)) ? [numberOf(folder, ref)] : []));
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

/** An empty repository. A server has no files of its own. */
export function begin(folder: string, kind: 'folder' | 'server' = 'folder'): void {
  const place = at(kind === 'server' ? folder : `${folder}/.git`);
  for (const part of ['objects/info', 'objects/pack', 'refs/heads', 'refs/tags']) mkdirSync(path.join(place, part), { recursive: true });
  writeFileSync(path.join(place, 'HEAD'), 'ref: refs/heads/main\n');
  writeFileSync(path.join(place, 'config'), `${CONFIG}\tbare = ${kind === 'server'}\n${kind === 'server' ? '' : '\tlogallrefupdates = true\n'}`);
}

/** A server with one branch of two commits, and a copy of it. Each test has a pair of its own. */
export function copy(name: string): void {
  for (const part of ['-server', '']) cpSync(at(`first${part}`), at(`${name}${part}`), { recursive: true });
  const config = at(`${name}/.git/config`);
  writeFileSync(config, readFileSync(config, 'utf8').replace('first-server', `${name}-server`));
}
/** The server gets everything this folder has, and its branch stands where ours does. */
function give(name: string, branch = 'main'): void {
  cpSync(at(`${name}/.git/objects`), at(`${name}-server/objects`), { recursive: true, force: false, errorOnExist: false });
  point(`${name}-server`, `refs/heads/${branch}`, numberOf(name, `refs/heads/${branch}`));
}
/** A folder with two files, and a server where somebody has changed them, or others. */
export function changed(name: string, theirs: Files, ours: Files = { 'a.txt': 'one\n', 'b.txt': 'one\n' }): void {
  copy(name);
  const main = 'refs/heads/main';
  lay(name, main, 'files', ours);
  const before = numberOf(name, main);
  lay(name, main, 'theirs', { ...ours, ...theirs });
  give(name);
  point(name, main, before);
  run(name, 'reset', '-q', '--hard');
}
/** The folder hears where a branch of its server is, as after a fetch. False when there is none. */
export function take(folder: string, server: string, branch: string): boolean {
  const [, address = ''] = new RegExp(String.raw`\[remote "${server}"\][^[]*?url = (.+)`, 'u').exec(readFileSync(path.join(folder, '.git/config'), 'utf8')) ?? [];
  const there = path.join(address, 'refs/heads', branch);
  if (!existsSync(there)) return false;
  cpSync(path.join(address, 'objects'), path.join(folder, '.git/objects'), { recursive: true, force: false });
  const here = path.join(folder, '.git/refs/remotes', server, branch);
  mkdirSync(path.dirname(here), { recursive: true });
  cpSync(there, here);
  return true;
}
/** Somebody else sends something to that server. */
export const others = (name: string, branch: string, ...titles: readonly string[]): void => { write(`${name}-server`, `refs/heads/${branch}`, titles); };

export function openShops(): void {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-shops-')));
  begin('first-server', 'server');
  begin('first');
  set('first', 'remote "origin"', `url = ${at('first-server').replaceAll('\\', '/')}`, 'fetch = +refs/heads/*:refs/remotes/origin/*');
  set('first', 'branch "main"', 'remote = origin', 'merge = refs/heads/main');
  commit('first', 'one', 'two');
  give('first');
  const [log, sent] = [at('first/.git/logs/refs/remotes/origin/main'), numberOf('first', 'refs/heads/main')];
  point('first', 'refs/remotes/origin/main', sent);
  // Git writes down when it has sent something.
  mkdirSync(path.dirname(log), { recursive: true });
  writeFileSync(log, `${'0'.repeat(LONG)} ${sent} Ann <a@example.com> ${clock / SECOND} +0000\tupdate by push\n`);
}
export const closeShops = async (): Promise<void> => { await clear(root); };
