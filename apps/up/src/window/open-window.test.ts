import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { freeProfile } from './browser';
import { openWindow } from './open-window';

let home = '';
beforeEach(() => { home = mkdtempSync(path.join(tmpdir(), 'gripterm-open-')); });
afterEach(() => { rmSync(home, { recursive: true, force: true, maxRetries: 5 }); });

const NODE = async (script: string): Promise<number | null> => await new Promise((resolve) => {
  openWindow({ browser: process.execPath, extra: ['-e', script, '--'] }, 'http://127.0.0.1:1/#key', home).onEnd(resolve);
});

it('a window is a program with its own end', async () => {
  // Node takes the script and passes over the rest, as a browser would pass over what it does not know.
  expect(await NODE('process.exit(4)')).toBe(4);
});

it('is told where to go and which folder is its own', async () => {
  expect(await NODE(`process.exit(process.argv.includes('--app=http://127.0.0.1:1/#key') && process.argv.some((flag) => flag.startsWith('--user-data-dir=')) ? 0 : 1)`)).toBe(0);
});

it('throws away the folder where the browser had signed in', async () => {
  const old = path.join(home, 'window');
  mkdirSync(old);
  expect(await NODE('process.exit(0)')).toBe(0);
  await expect.poll(() => existsSync(old)).toBe(false);
});

it('may paste from the first moment', async () => {
  expect(await NODE(`process.exit(require('fs').existsSync(${JSON.stringify(path.join(home, 'browser/Default/Preferences'))}) ? 0 : 1)`)).toBe(0);
});

it('a browser may hand its window over to another process of its own: the window ends with that one', async () => {
  const lock = path.join(home, 'browser/lockfile');
  const holder = path.join(home, 'holder.ps1');
  writeFileSync(holder, `$file = [IO.File]::Open('${lock}', 'OpenOrCreate', 'ReadWrite', 'None'); 'held'; Start-Sleep -Milliseconds 700; $file.Close()`);
  // What a child starts outlives the child only when somebody stands between them.
  const HANDS_OVER = `require('fs').mkdirSync(${JSON.stringify(path.dirname(lock))}, { recursive: true });
    require('child_process').spawn('cmd.exe', ['/d', '/c', 'powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ${JSON.stringify(holder)}], { windowsHide: true }).stdout.once('data', () => { process.exit(0); });`;
  expect(await NODE(HANDS_OVER)).toBe(0);
  expect(freeProfile(home).folder).toBe(path.join(home, 'browser'));
});

it('has the environment it was given and no other', async () => {
  vi.stubEnv('GRIPTERM_OF_SOMEBODY', 'yes');
  const end = await new Promise((resolve) => {
    openWindow({ browser: process.execPath, extra: ['-e', "process.exit(process.env.MINE === 'yes' && process.env.GRIPTERM_OF_SOMEBODY === undefined ? 5 : 6)", '--'], env: { MINE: 'yes' } }, 'x', home).onEnd(resolve);
  });
  vi.unstubAllEnvs();
  expect(end).toBe(5);
});

it('a browser that is not there is a window that did not open, not a fall of the program', async () => {
  const end = await new Promise((resolve) => { openWindow({ browser: path.join(home, 'nothing.exe'), extra: [] }, 'x', home).onEnd(resolve); });
  expect(end).toBeNull();
});

it('can be closed from here', async () => {
  const window = openWindow({ browser: process.execPath, extra: ['-e', 'setInterval(() => {}, 1000)', '--'] }, 'x', home);
  const end = new Promise((resolve) => { window.onEnd(resolve); });
  window.close();
  expect(await end).not.toBe(0);
});
