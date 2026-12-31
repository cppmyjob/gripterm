import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Npm } from './npm';
import { ON_WINDOWS } from '../testing/this-system';

/** Stands in the place of npm: says what it was asked and with which memory, and leaves something in it. */
const PRETENDS = `@echo asked %*
@echo memory %npm_config_cache% tries %npm_config_fetch_retries% waits %npm_config_fetch_timeout% in %CD%
@echo it complains 1>&2
@echo log> "%npm_config_cache%\\log.txt"
@if "%1"=="fail" exit /b 3
`;
const PRETENDS_ON_A_MAC = `#!/bin/sh
echo "asked $*"
echo "memory $npm_config_cache tries $npm_config_fetch_retries waits $npm_config_fetch_timeout in $PWD"
echo it complains >&2
echo log > "$npm_config_cache/log.txt"
[ "$1" != fail ] || exit 3
`;

let root = '';
let npm = new Npm({});
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'gripterm npm-'));
  mkdirSync(path.join(root, 'bin'));
  if (ON_WINDOWS) writeFileSync(path.join(root, 'bin/npm.cmd'), PRETENDS);
  else writeFileSync(path.join(root, 'bin/npm'), PRETENDS_ON_A_MAC, { mode: 0o755 });
  npm = new Npm({ PATH: path.join(root, 'bin'), ComSpec: process.env.ComSpec ?? '', NPM_CONFIG_CACHE: 'C:\\the\\one\\of\\the\\person', TEMP: root });
});
afterEach(() => {
  npm.forget();
  rmSync(root, { recursive: true, force: true });
});

const memoryIn = (out: string): string => /memory (.+) tries 0 waits 60000 in/u.exec(out)?.[1] ?? '';

it('runs as in a console, with a memory of its own, without trying again and without waiting for minutes', async () => {
  const { ok, out, said } = await npm.run('view', 'gripterm', 'version');
  expect([ok, out.includes('asked view gripterm version'), out.includes('it complains'), said.includes('it complains')]).toStrictEqual([true, true, false, true]);
  const memory = memoryIn(out);
  expect(path.basename(memory)).toMatch(/^gripterm-npm-/u);
  // Where it stands there are no settings of somebody's project.
  expect(out).toContain(`in ${ON_WINDOWS ? memory : realpathSync.native(memory)}`);
});

it('one that cannot be started at all is a failure that says why', async () => {
  rmSync(memoryIn((await npm.run('root')).out), { recursive: true });
  expect(await npm.run('view')).toStrictEqual({ ok: false, out: '', said: expect.stringContaining('ENOENT') as string });
});

it('the memory is the same for every question, and it can be thrown away', async () => {
  const first = memoryIn((await npm.run('root')).out);
  const second = memoryIn((await npm.run('view')).out);
  expect([second, readFileSync(path.join(first, 'log.txt'), 'utf8').trim()]).toStrictEqual([first, 'log']);
  npm.forget();
  expect(existsSync(first)).toBe(false);
  npm.forget();
});

it.runIf(ON_WINDOWS)('a memory that somebody still holds stays where it is, and that is no reason to complain: all went well', async () => {
  const memory = memoryIn((await npm.run('root')).out);
  // Windows does not take a folder away from a program that stands in it.
  const holder = spawn(process.execPath, ['-e', 'console.log("here"); setTimeout(() => {}, 20000)'], { cwd: memory, windowsHide: true });
  await new Promise((resolve) => { holder.stdout.once('data', resolve); });
  npm.forget();
  expect(existsSync(memory)).toBe(true);
  holder.kill();
  await new Promise((resolve) => { holder.once('exit', resolve); });
  rmSync(memory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

it('says when it could not', async () => {
  expect(await npm.run('fail')).toMatchObject({ ok: false });
});
