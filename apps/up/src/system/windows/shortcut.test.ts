import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { shortcut } from './shortcut';
import { askWindows } from './ask-windows';
import { ON_WINDOWS } from '../../testing/this-system';

/** Letters no single alphabet of Windows has together. */
const NAME = 'a \u043F\u0430\u043F\u043A\u0430 \u4F60';
const READ = `$link = (New-Object -ComObject Shell.Application).Namespace($env:AT).ParseName('Gripterm.lnk').GetLink
$icon = ''; [void]$link.GetIconLocation([ref]$icon)
$answer = @($link.Path, $link.Arguments, $link.WorkingDirectory, $icon) -join '|'`;

let root = '';
let desktop = '';
let said: string[] = [];
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'gripterm-shortcut-'));
  desktop = path.join(root, NAME);
  mkdirSync(desktop);
  said = [];
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

const env = (): Record<string, string> => ({ ...process.env as Record<string, string>, GRIPTERM_DESKTOP: desktop });
const make = async (folder: string): Promise<number> => await shortcut({ env: env(), folder, program: path.join(root, 'installed'), say: (line) => { said.push(line); } });

it.runIf(ON_WINDOWS)('opens the window without a console, by the very Node and the very program that have made it', async () => {
  expect(await make(desktop)).toBe(0);
  const read = await askWindows({ words: READ, given: { AT: desktop }, env: env() });
  const program = path.join(root, 'installed');
  expect(read?.split('|')).toStrictEqual([
    expect.stringMatching(/\\System32\\conhost\.exe$/iu), `--headless "${process.execPath}" "${path.join(program, 'gripterm.mjs')}" up --no-console`, desktop, path.join(program, 'gripterm.ico'),
  ]);
  expect(said.join('\n')).toContain(path.join(desktop, 'Gripterm.lnk'));
  expect(said.join('\n')).toContain(`New terminals start in ${desktop}`);
});

it.runIf(ON_WINDOWS)('names Node by its own place: the link it was started by may lead to another one tomorrow, or nowhere', async () => {
  const [real, link] = [path.join(root, 'version 24'), path.join(root, 'current')];
  mkdirSync(real);
  writeFileSync(path.join(real, 'node.exe'), '');
  symlinkSync(real, link, 'junction');
  vi.spyOn(process, 'execPath', 'get').mockReturnValue(path.join(link, 'node.exe'));
  expect(await make(desktop)).toBe(0);
  expect((await askWindows({ words: READ, given: { AT: desktop }, env: env() }))?.split('|')[1]).toContain(`--headless "${path.join(real, 'node.exe')}" `);
});

it.runIf(ON_WINDOWS)('made once more takes the place of the first one', async () => {
  await make(root);
  expect(await make(desktop)).toBe(0);
  expect((await askWindows({ words: READ, given: { AT: desktop }, env: env() }))?.split('|')[2]).toBe(desktop);
});

it.runIf(ON_WINDOWS)('says so when there is no place for it', async () => {
  desktop = path.join(root, 'nowhere');
  expect(await make(root)).toBe(1);
  expect(said).toStrictEqual(['Windows did not let Gripterm put a shortcut on the desktop.']);
  expect(existsSync(desktop)).toBe(false);
});
