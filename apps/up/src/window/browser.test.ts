import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findBrowser, forgetTheAccount, freeProfile, prepare, windowArguments } from './browser';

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
    expect(freeProfile(home)).toStrictEqual({ folder: path.join(home, 'browser'), fresh: true });
    put('browser/Preferences');
    expect(freeProfile(home)).toStrictEqual({ folder: path.join(home, 'browser'), fresh: false });
  });

  it('is free again when the browser has left its file behind', () => {
    put('browser/lockfile');
    expect(freeProfile(home).folder).toBe(path.join(home, 'browser'));
  });

  it('is another one while a window of an earlier program still has it', async () => {
    const { letGo } = await hold(put('browser/lockfile'));
    expect(freeProfile(home)).toStrictEqual({ folder: path.join(home, 'browser-2'), fresh: true });
    await letGo();
    expect(freeProfile(home).folder).toBe(path.join(home, 'browser'));
  });
});

/** The browser holds this file for itself alone. Node cannot do that, so somebody else does it here. */
async function hold(lock: string): Promise<{ readonly letGo: () => Promise<void> }> {
  const holder = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${lock}', 'Open', 'ReadWrite', 'None'); 'held'; [Console]::ReadLine(); $f.Close()`], { windowsHide: true });
  await new Promise((resolve) => { holder.stdout.once('data', resolve); });
  return {
    letGo: async () => {
      holder.stdin.end('\n');
      await new Promise((resolve) => { holder.once('close', resolve); });
    },
  };
}

describe('the folders of the first windows, where the browser had signed in by itself', () => {
  it('are thrown away, and nothing beside them is', async () => {
    for (const file of ['window/Local State', 'window/Default/Preferences', 'window-2/Local State', 'browser/Local State', 'desk.json', 'window.txt', 'windows/Local State']) put(file);
    expect((await forgetTheAccount(home)).toSorted()).toStrictEqual(['window', 'window-2']);
    expect(readdirSync(home).toSorted()).toStrictEqual(['browser', 'desk.json', 'window.txt', 'windows']);
  });

  it('a folder of the person that only has the same name stays: no browser has left its mark there', async () => {
    put('window/letter to my landlord.txt');
    expect(await forgetTheAccount(home)).toStrictEqual([]);
    expect(readdirSync(path.join(home, 'window'))).toStrictEqual(['letter to my landlord.txt']);
  });

  it('stay whole while a window still has them, and go the next time', async () => {
    put('window/Local State');
    const { letGo } = await hold(put('window/lockfile'));
    expect(await forgetTheAccount(home)).toStrictEqual([]);
    expect(readdirSync(path.join(home, 'window')).toSorted()).toStrictEqual(['Local State', 'lockfile']);
    await letGo();
    expect(await forgetTheAccount(home)).toStrictEqual(['window']);
    expect(readdirSync(home)).toStrictEqual([]);
  });

  it('are no reason to fall when something in them cannot be deleted yet', async () => {
    put('window/Local State');
    const { letGo } = await hold(put('window/Default/History'));
    expect(await forgetTheAccount(home)).toStrictEqual([]);
    await letGo();
    // What was left is still known for what it is.
    expect(await forgetTheAccount(home)).toStrictEqual(['window']);
    expect(readdirSync(home)).toStrictEqual([]);
  });

  it('are no reason to fall when there is nothing to look into', async () => {
    expect(await forgetTheAccount(path.join(home, 'nowhere'))).toStrictEqual([]);
  });
});

describe('what the browser is told before it opens the window', () => {
  const written = (): unknown => JSON.parse(readFileSync(path.join(home, 'Default/Preferences'), 'utf8'));
  const allowed = { 'http://127.0.0.1,*': { setting: 1 } };

  it('our page may read what was copied, on every port: the browser would ask again at every start, because the port is another one', () => {
    prepare(home);
    expect(written()).toStrictEqual({ profile: { content_settings: { exceptions: { clipboard: allowed } } } });
  });

  it('the window stands where it was closed: the browser has written that under a name it does not look for', () => {
    const [stood, other] = [{ left: 200, right: 1100, maximized: true }, { left: 1 }];
    writeFileSync(put('Default/Preferences'), JSON.stringify({ browser: { app_window_placement: { 127: { 0: { 0: { '1_/': stood } } }, 'example.com_/': other } } }));
    prepare(home);
    expect(written()).toMatchObject({ browser: { app_window_placement: { '127.0.0.1_/': stood, 'example.com_/': other } } });
    // A browser that writes it under the right name one day finds it there as it was.
    const before = written();
    prepare(home);
    expect([before, written()]).toStrictEqual([{ ...before as object, browser: { app_window_placement: { '127.0.0.1_/': stood, 'example.com_/': other } } }, before]);
  });

  it('and nothing else it has written there changes', () => {
    writeFileSync(put('Default/Preferences'), JSON.stringify({ browser: { width: 1 }, profile: { name: 'x', content_settings: { exceptions: { sound: {} } } } }));
    prepare(home);
    expect(written()).toStrictEqual({ browser: { width: 1 }, profile: { name: 'x', content_settings: { exceptions: { sound: {}, clipboard: allowed } } } });
  });

  it('a file that cannot be read stays as it is. Then the browser asks, and opens the window where it likes', () => {
    writeFileSync(put('Default/Preferences'), 'half a fi');
    prepare(home);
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

  it('never with the account of the person: a browser with a new folder would sign in by itself, and fetch what it knows of them', () => {
    const args = windowArguments('x', { folder: '/', fresh: true });
    expect(args).toContain('--disable-sync');
    // The browser reads only the last list of this kind.
    expect(args.filter((flag) => flag.startsWith('--disable-features='))).toStrictEqual(['--disable-features=Translate,msImplicitSignin']);
  });

  it('gets a size only the first time: later it remembers its own', () => {
    const size = (fresh: boolean): readonly string[] => windowArguments('x', { folder: '/', fresh }).filter((flag) => flag.startsWith('--window-size'));
    expect([size(true).length, size(false).length]).toStrictEqual([1, 0]);
  });
});
