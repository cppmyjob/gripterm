import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findBrowser, freeProfile, letItPaste, windowArguments } from './browser';

let home = '';
beforeEach(() => { home = mkdtempSync(path.join(tmpdir(), 'gripterm-browser-')); });
afterEach(() => { rmSync(home, { recursive: true, force: true }); });

function put(file: string): string {
  const full = path.join(home, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, '');
  return full;
}

describe('the browser that draws the window', () => {
  const env = (): Record<string, string> => ({ 'ProgramFiles(x86)': path.join(home, 'x86'), ProgramFiles: path.join(home, 'x64'), LOCALAPPDATA: path.join(home, 'local') });

  it('is Edge, wherever it was installed', () => {
    put('x64/Google/Chrome/Application/chrome.exe');
    const edge = put('local/Microsoft/Edge/Application/msedge.exe');
    expect(findBrowser(env())).toBe(edge);
  });

  it('is Chrome when there is no Edge, and nothing when there is neither', () => {
    expect(findBrowser(env())).toBeNull();
    expect(findBrowser({})).toBeNull();
    const chrome = put('x64/Google/Chrome/Application/chrome.exe');
    expect(findBrowser(env())).toBe(chrome);
  });
});

describe('the folder of the window', () => {
  it('is the same every time, so the window remembers its place', () => {
    expect(freeProfile(home)).toStrictEqual({ folder: path.join(home, 'window'), fresh: true });
    put('window/Preferences');
    expect(freeProfile(home)).toStrictEqual({ folder: path.join(home, 'window'), fresh: false });
  });

  it('is free again when the browser has left its file behind', () => {
    put('window/lockfile');
    expect(freeProfile(home).folder).toBe(path.join(home, 'window'));
  });

  it('is another one while a window of an earlier program still has it', async () => {
    // The browser holds this file for itself alone. Node cannot do that, so somebody else does it here.
    const lock = put('window/lockfile');
    const holder = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${lock}', 'Open', 'ReadWrite', 'None'); 'held'; [Console]::ReadLine(); $f.Close()`], { windowsHide: true });
    await new Promise((resolve) => { holder.stdout.once('data', resolve); });
    expect(freeProfile(home)).toStrictEqual({ folder: path.join(home, 'window-2'), fresh: true });
    holder.stdin.end('\n');
    await new Promise((resolve) => { holder.once('close', resolve); });
    expect(freeProfile(home).folder).toBe(path.join(home, 'window'));
  });
});

describe('what was copied', () => {
  const written = (): unknown => JSON.parse(readFileSync(path.join(home, 'Default/Preferences'), 'utf8'));
  const allowed = { 'http://127.0.0.1,*': { setting: 1 } };

  it('may be read by our page on every port: the browser would ask again at every start, because the port is another one', () => {
    letItPaste(home);
    expect(written()).toStrictEqual({ profile: { content_settings: { exceptions: { clipboard: allowed } } } });
  });

  it('and nothing else the browser has written there changes', () => {
    writeFileSync(put('Default/Preferences'), JSON.stringify({ browser: { width: 1 }, profile: { name: 'x', content_settings: { exceptions: { sound: {} } } } }));
    letItPaste(home);
    expect(written()).toStrictEqual({ browser: { width: 1 }, profile: { name: 'x', content_settings: { exceptions: { sound: {}, clipboard: allowed } } } });
  });

  it('is asked for by the browser when its file cannot be read, and the file stays as it is', () => {
    writeFileSync(put('Default/Preferences'), 'half a fi');
    letItPaste(home);
    expect(readFileSync(path.join(home, 'Default/Preferences'), 'utf8')).toBe('half a fi');
  });
});

describe('how the window is opened', () => {
  it('as a window of its own that ends with its last page, in English, and never asks anything', () => {
    const args = windowArguments('http://127.0.0.1:1/#key', { folder: '/data/window', fresh: false });
    expect(args).toContain('--app=http://127.0.0.1:1/#key');
    expect(args).toContain('--user-data-dir=/data/window');
    for (const flag of ['--no-first-run', '--no-default-browser-check', '--disable-background-mode', '--lang=en-US']) expect(args).toContain(flag);
  });

  it('gets a size only the first time: later it remembers its own', () => {
    const size = (fresh: boolean): readonly string[] => windowArguments('x', { folder: '/', fresh }).filter((flag) => flag.startsWith('--window-size'));
    expect([size(true).length, size(false).length]).toStrictEqual([1, 0]);
  });
});
