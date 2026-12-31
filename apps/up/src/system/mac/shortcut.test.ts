import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ask } from '../../programs/ask';
import { asMacIcon, shortcut } from './shortcut';

vi.mock('../../programs/ask');

let home = '';
/** What the Mac was told to do, and it makes a program as it makes them. */
let tools: string[] = [];
beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'gripterm-shortcut-'));
  tools = [];
  vi.mocked(ask).mockImplementation(async ({ file, args }) => {
    tools.push(path.posix.basename(file));
    const inside = path.join(args[1] ?? '', 'Contents/Resources');
    if (file.endsWith('osacompile')) {
      mkdirSync(inside, { recursive: true });
      writeFileSync(path.join(inside, 'Assets.car'), 'the picture of a script');
    }
    return await Promise.resolve('');
  });
});
afterEach(() => { rmSync(home, { recursive: true, force: true }); });

const said: string[] = [];
const make = async (exists: (file: string) => boolean = () => false): Promise<number> => {
  said.length = 0;
  return await shortcut({ env: { HOME: home }, folder: "/work/Ben's shop", program: '/lib/gripterm', say: (line) => { said.push(line); } }, exists);
};
const written = (file: string): string => readFileSync(path.join(home, 'Applications/Gripterm.app/Contents', file), 'utf8');

it('Gripterm is put among the programs of the person. From there it starts in the folder where that was wanted, and lets the program go at once', async () => {
  expect([await make(), said[0]]).toStrictEqual([0, expect.stringContaining("New terminals start in /work/Ben's shop unless you say otherwise.")]);
  const start = written('Resources/start');
  expect(start.startsWith('#!/bin/sh\n')).toBe(true);
  expect(start).toContain(String.raw`cd '/work/Ben'\''s shop' 2>/dev/null`);
  expect(start).toContain(`nohup '${process.execPath}' '/lib/gripterm/gripterm.mjs' up --no-console > /dev/null 2>&1 &`);
  expect(written('Info.plist')).toContain('<key>CFBundleExecutable</key><string>applet</string>');
});

it('the icon is a real program that the Mac makes, and is signed when all is in it. One that is only a script would run by the translator for Intel', async () => {
  await make();
  writeFileSync(path.join(home, 'Applications/Gripterm.app/Contents/Resources/of-an-older-one'), '');
  await make();
  expect([tools, vi.mocked(ask).mock.calls[0]?.[0].args.at(-1), vi.mocked(ask).mock.lastCall?.[0].args]).toStrictEqual([['osacompile', 'codesign', 'osacompile', 'codesign'], expect.stringContaining('path to resource "start"'), ['--force', '--sign', '-', path.posix.join(home, 'Applications/Gripterm.app')]]);
  expect(['Assets.car', 'of-an-older-one', 'start'].map((name) => existsSync(path.join(home, 'Applications/Gripterm.app/Contents/Resources', name)))).toStrictEqual([false, false, true]);
});

it('the icon of Gripterm is the same there. A Mac wants its picture in another wrapper', async () => {
  const icon = readFileSync(new URL('../../../gripterm.ico', import.meta.url));
  const own = asMacIcon(icon) ?? Buffer.alloc(0);
  expect([own.subarray(0, 4).toString(), own.readUInt32BE(4) === own.length, own.subarray(8, 12).toString(), own.readUInt32BE(12) === own.length - 8, own.subarray(17, 20).toString()]).toStrictEqual(['icns', true, 'ic08', true, 'PNG']);
  expect(asMacIcon(Buffer.alloc(6))).toBeNull();
  writeFileSync(path.join(home, 'gripterm.ico'), icon);
  await shortcut({ env: { HOME: home }, folder: '/', program: home, say: () => undefined });
  expect(readFileSync(path.join(home, 'Applications/Gripterm.app/Contents/Resources/gripterm.icns')).equals(own)).toBe(true);
});

it('goes to Node by the link that stays when Homebrew brings another version', async () => {
  await make((file) => file === '/usr/local/bin/node');
  expect(written('Resources/start')).toContain("nohup '/usr/local/bin/node'");
});

it('the person hears it when the Mac does not let that happen', async () => {
  vi.mocked(ask).mockResolvedValueOnce(null);
  expect([await make(), said]).toStrictEqual([1, ['macOS did not let Gripterm put itself among your programs: /usr/bin/osacompile did not do its work.']]);
});
