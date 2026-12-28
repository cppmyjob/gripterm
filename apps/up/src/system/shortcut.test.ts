import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { shortcut } from './shortcut';
import { askWindows } from './windows';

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
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

const env = (): Record<string, string> => ({ ...process.env as Record<string, string>, GRIPTERM_DESKTOP: desktop });
const make = async (folder: string): Promise<number> => await shortcut({ env: env(), folder, program: path.join(root, 'installed'), say: (line) => { said.push(line); } });

it('opens the window without a console, by the very Node and the very program that have made it', async () => {
  expect(await make(desktop)).toBe(0);
  const read = await askWindows({ words: READ, given: { AT: desktop }, env: env() });
  const program = path.join(root, 'installed');
  expect(read?.split('|')).toStrictEqual([
    expect.stringMatching(/\\System32\\conhost\.exe$/iu), `--headless "${process.execPath}" "${path.join(program, 'gripterm.mjs')}" up --no-console`, desktop, path.join(program, 'gripterm.ico'),
  ]);
  expect(said.join('\n')).toContain(path.join(desktop, 'Gripterm.lnk'));
  expect(said.join('\n')).toContain(`New terminals start in ${desktop}`);
});

it('made once more takes the place of the first one', async () => {
  await make(root);
  expect(await make(desktop)).toBe(0);
  expect((await askWindows({ words: READ, given: { AT: desktop }, env: env() }))?.split('|')[2]).toBe(desktop);
});

it('says so when there is no place for it', async () => {
  desktop = path.join(root, 'nowhere');
  expect(await make(root)).toBe(1);
  expect(said).toStrictEqual(['Windows did not let Gripterm put a shortcut on the desktop.']);
  expect(existsSync(desktop)).toBe(false);
});
