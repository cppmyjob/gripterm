import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Elsewhere, starter } from './elsewhere';
import { ON_WINDOWS } from '../../testing/this-system';

const FILE = 'C:\\work\\my shop\\a.ts';
let root = '';
let started: (readonly [string, readonly string[], boolean])[] = [];
const at = (way: string): string => path.join(root, way);
const elsewhere = (...folders: readonly string[]): Elsewhere => new Elsewhere({ Path: folders.map(at).join(path.delimiter), SystemRoot: 'C:\\Windows' }, async (file, args, asWritten) => { started.push([file, args, asWritten]); return await Promise.resolve(null); });

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'gripterm-elsewhere-'));
  for (const file of ['code/Code.exe', 'code/bin/code.cmd', 'cursor/Cursor.exe', 'cursor/resources/app/bin/cursor.cmd', 'lonely/code.cmd']) {
    mkdirSync(path.dirname(at(file)), { recursive: true });
    writeFileSync(at(file), '');
  }
});
afterAll(() => { rmSync(root, { recursive: true, force: true }); });
beforeEach(() => { started = []; });

describe.runIf(ON_WINDOWS)('a file in the editor of the person', () => {
  it('goes to the program itself, at the line: the command beside it needs a shell', async () => {
    expect(await elsewhere('lonely', 'code/bin').open({ what: 'editor', path: FILE, line: 12 })).toStrictEqual({});
    await elsewhere('cursor/resources/app/bin').open({ what: 'editor', path: FILE, line: null });
    expect(started).toStrictEqual([[at('code/Code.exe'), ['--goto', `${FILE}:12`], false], [at('cursor/Cursor.exe'), [FILE], false]]);
  });

  it('opens in the one every Windows has when there is no other', async () => {
    await elsewhere('nowhere').open({ what: 'editor', path: FILE, line: 12 });
    expect(started).toStrictEqual([['C:\\Windows\\System32\\notepad.exe', [FILE], false]]);
  });
});

it.runIf(ON_WINDOWS)('a file is shown in its folder: this program wants its quotes in the middle of a word', async () => {
  await elsewhere().open({ what: 'folder', path: FILE, line: null });
  expect(started).toStrictEqual([['C:\\Windows\\explorer.exe', [`/select,"${FILE}"`], true]]);
});

describe.runIf(ON_WINDOWS)('a page of the web', () => {
  it('opens in the browser of the person', async () => {
    await elsewhere().open({ what: 'browser', path: 'https://example.com/a?b=1&c=2', line: null });
    expect(started).toStrictEqual([['C:\\Windows\\System32\\rundll32.exe', ['url.dll,FileProtocolHandler', 'https://example.com/a?b=1&c=2'], false]]);
  });

  it.each(['file:///C:/a.exe', 'javascript:alert(1)', 'C:\\Windows\\System32\\calc.exe', 'https://example.com/a b', 'mailto:a@example.com', 'not an address'])('and nothing else does: %s', async (address) => {
    expect(await elsewhere().open({ what: 'browser', path: address, line: null })).toStrictEqual({ refused: 'This is no address of a web page.' });
    expect(started).toStrictEqual([]);
  });
});

it.runIf(ON_WINDOWS)('a program that does not start says so', async () => {
  const broken = new Elsewhere({}, async () => await Promise.resolve('There is no such program.'));
  expect(await broken.open({ what: 'folder', path: FILE, line: null })).toStrictEqual({ refused: 'There is no such program.' });
});

it.runIf(ON_WINDOWS)('a program is started without what another editor has left, and one that is not there is no surprise', async () => {
  const start = starter({ ...process.env as Record<string, string>, VSCODE_IPC_HOOK: 'pipe', ELECTRON_RUN_AS_NODE: '1' });
  const file = at('seen.txt');
  expect(await start(process.execPath, ['-e', `require('node:fs').writeFileSync(${JSON.stringify(file)}, String(Object.keys(process.env).filter((name) => /^(?:VSCODE|ELECTRON)/.test(name)).length))`], false)).toBeNull();
  await expect.poll(() => (existsSync(file) ? readFileSync(file, 'utf8') : ''), { timeout: 40_000 }).toBe('0');
  expect(await start(at('nobody.exe'), [], false)).toContain('ENOENT');
});
