import { type ChildProcess, execFileSync, fork, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ON_A_MAC } from '../../testing/this-system';
import { MAC } from '.';

/** The other tests of this folder say what the Mac answers. Here it answers itself. */
const SOON = { timeout: 20_000 };
const env = process.env as Record<string, string>;
/** Letters no single alphabet has together, a quote and a dollar. */
const NAME = "a \u043F\u0430\u043F\u043A\u0430 \u4F60 'x' $HOME.txt";

let root = '';
const running: ChildProcess[] = [];
beforeEach(() => { root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-mac-'))); });
afterEach(() => {
  for (const one of running.splice(0)) one.kill('SIGKILL');
  rmSync(root, { recursive: true, force: true });
});
function put(name: string, text = name): string {
  const file = path.join(root, name);
  writeFileSync(file, text);
  return file;
}
const isThere = (pid: number): boolean => { try { return process.kill(pid, 0); } catch { return false; } };

describe.runIf(ON_A_MAC)('a Mac', () => {
  it('moves a file to its Trash, and leaves what the Trash does not take', async () => {
    const file = put(NAME);
    expect([await MAC.recycle(file, env), existsSync(file)]).toStrictEqual([null, false]);
    rmSync(path.join(homedir(), '.Trash', NAME), { force: true });
    expect(await MAC.recycle('/usr/bin/true', env)).toStrictEqual({ refused: expect.stringMatching(/^\S.*It stays where it is\.$/u) as string });
  });

  it('gives a file another name, only another letter too, and writes over nothing', async () => {
    const [from, taken] = [put(NAME, 'from'), put('taken.txt', 'taken')];
    expect(await MAC.moveTo(from, taken, env)).toStrictEqual({ refused: 'This name is taken.' });
    expect(await MAC.moveTo(path.join(root, 'nothing'), path.join(root, 'x'), env)).toStrictEqual({ refused: 'It is not there any more.' });
    expect([await MAC.moveTo(taken, path.join(root, 'Taken.txt'), env), await MAC.moveTo(from, path.join(root, 'new \u4F60.txt'), env)]).toStrictEqual([null, null]);
    expect([readdirSync(root).toSorted(), readFileSync(path.join(root, 'Taken.txt'), 'utf8')]).toStrictEqual([['Taken.txt', 'new \u4F60.txt'], 'taken']);
  });

  it('ends a program with all it has started, also what has a group of its own', async () => {
    const said = path.join(root, 'pids');
    const since = Date.now();
    const program = spawn('/bin/sh', ['-c', `sleep 300 & echo $! >> '${said}'; "${process.execPath}" -e 'const c = require("child_process").spawn("/bin/sleep", ["301"], { detached: true, stdio: "ignore" }); require("fs").appendFileSync(process.argv[1], c.pid + "\\n"); setInterval(() => {}, 1000)' '${said}'`], { detached: true, stdio: 'ignore' });
    running.push(program);
    await expect.poll(() => (existsSync(said) ? readFileSync(said, 'utf8').trim().split('\n').length : 0), SOON).toBe(2);
    const pids = readFileSync(said, 'utf8').trim().split('\n').map(Number);
    const ended = await MAC.endTree({ pid: program.pid ?? 0, since, endedAt: null }, env);
    expect(ended).toEqual(expect.arrayContaining([program.pid, ...pids]));
    await expect.poll(() => pids.filter(isThere), SOON).toStrictEqual([]);
  });

  it('a terminal takes a command along that its agent has left running, and an agent that says goodbye has the time for it', async () => {
    const [pids, bye] = [path.join(root, 'pids'), path.join(root, 'bye')];
    const agent = `const { spawn } = require('child_process'); const fs = require('fs');
      const one = spawn('/bin/sleep', ['300'], { detached: true, stdio: 'ignore' }); fs.writeFileSync(${JSON.stringify(pids)}, one.pid + ' ' + process.pid);
      process.on('SIGHUP', () => setTimeout(() => { fs.writeFileSync(${JSON.stringify(bye)}, 'bye'); process.exit(0); }, 700)); setInterval(() => {}, 1000);`;
    const keeper = fork(fileURLToPath(new URL('../../testing/raw-keeper.mjs', import.meta.url)), [], { execArgv: [], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    running.push(keeper);
    keeper.send({ kind: 'start', program: { file: process.execPath, args: ['-e', agent], folder: root, env }, size: { cols: 80, rows: 24 } });
    await expect.poll(() => existsSync(pids), SOON).toBe(true);
    const all = readFileSync(pids, 'utf8').split(' ').map(Number);
    keeper.kill('SIGINT');
    await new Promise((resolve) => { setTimeout(resolve, 500); });
    expect(all.filter(isThere)).toStrictEqual(all);
    keeper.send({ kind: 'stop' });
    await expect.poll(() => all.filter(isThere), SOON).toStrictEqual([]);
    expect([readFileSync(bye, 'utf8'), keeper.exitCode ?? await new Promise((resolve) => { keeper.once('exit', resolve); })]).toStrictEqual(['bye', 0]);
  });

  it('lets one program alone have a folder, until that is gone, however it went', async () => {
    const first = spawn(process.execPath, ['-e', `const fs = require('fs'); fs.openSync(${JSON.stringify(path.join(root, 'lock'))}, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_NONBLOCK | 0x20); console.log('has'); setInterval(() => {}, 1000)`], { stdio: ['ignore', 'pipe', 'inherit'] });
    running.push(first);
    await new Promise((resolve) => { first.stdout.once('data', resolve); });
    expect(MAC.takePlace(root)).toBeNull();
    first.kill('SIGKILL');
    await expect.poll(() => MAC.takePlace(root) === null, SOON).toBe(false);
  });

  it('knows by its number whose window has a folder, and by their keepers whose terminals run', () => {
    expect([MAC.holdsProfile(root), MAC.runsTerminals('/no/such/program')]).toStrictEqual([false, false]);
  });

  it('asks the shell of the person for what they have there', async () => {
    writeFileSync(path.join(root, '.zprofile'), 'export MY_KEY=x\n');
    writeFileSync(path.join(root, '.bash_profile'), 'export MY_KEY=y\nsleep 60 &\n');
    for (const [shell, key] of [['/bin/zsh', 'x'], ['/bin/bash', 'y']]) expect(await MAC.environment({ HOME: root, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', SHELL: shell })).toMatchObject({ MY_KEY: key, HOME: root, SHELL: shell });
  });

  it('puts Gripterm among the programs, and that is one', async () => {
    mkdirSync(path.join(root, 'work'));
    const said: string[] = [];
    expect(await MAC.shortcut({ env: { HOME: root }, folder: path.join(root, 'work'), program: '/lib/gripterm', say: (line) => { said.push(line); } })).toBe(0);
    const app = path.join(root, 'Applications/Gripterm.app/Contents');
    expect(execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleIdentifier', 'raw', path.join(app, 'Info.plist')], { encoding: 'utf8' }).trim()).toBe('io.github.cppmyjob.gripterm');
    expect(execFileSync('/bin/sh', ['-n', path.join(app, 'Resources/start')], { encoding: 'utf8' })).toBe('');
    expect(execFileSync('/usr/bin/lipo', ['-archs', path.join(app, 'MacOS/applet')], { encoding: 'utf8' })).toContain('arm64');
    expect(execFileSync('/usr/bin/codesign', ['--verify', '--strict', path.dirname(app)], { encoding: 'utf8' })).toBe('');
  });

  it('opens nothing for a page that is none', async () => {
    expect(await MAC.elsewhere(env).open({ what: 'folder', path: path.join(root, 'nothing'), line: null })).toHaveProperty('refused');
  });
});
