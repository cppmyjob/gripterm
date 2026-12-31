import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onlyOne } from '../storage/only-one';
import type { Answer } from './npm';
import type { System } from '../system/system';
import { update } from './update';
import { ON_WINDOWS } from '../testing/this-system';

const OF_WINDOWS = vi.hoisted(() => ({ asAdministrator: null, npm: 'npm.cmd' }));
const says = vi.hoisted((): { now: object } => ({ now: { asAdministrator: null, npm: 'npm.cmd' } }));
/** What this system says, unless a test wants another one. */
vi.mock('../system/here', async (original) => { const real = await original<{ readonly here: System }>(); return { ...real, here: { ...real.here, get says() { return { ...real.here.says, ...says.now }; } } }; });

const fine = (out: string): Answer => ({ ok: true, out, said: out });
const NO: Answer = { ok: false, out: '', said: 'npm error network' };

let root = '';
let data = '';
let said: string[] = [];
/** What npm was asked, and when nobody was to stop it any more. */
let asked: string[] = [];
let forgotten = 0;

const folder = (): string => path.join(root, 'gripterm');
const put = (version: string): void => {
  mkdirSync(folder(), { recursive: true });
  writeFileSync(path.join(folder(), 'package.json'), JSON.stringify({ version }));
};
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'gripterm-update-'));
  data = path.join(root, randomUUID());
  said = [];
  asked = [];
  forgotten = 0;
  put('0.9.0');
});
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

/** An npm that knows this newest version, and does what it is asked for unless the test says otherwise. */
async function run(wanted: string | null, newest: Answer = fine('0.10.0\n'), answers: Readonly<Record<string, () => Answer | Promise<Answer>>> = {}): Promise<number> {
  const npm = {
    run: async (command: string, ...args: readonly string[]): Promise<Answer> => {
      asked.push([command, ...args].join(' '));
      const usual: Readonly<Record<string, () => Answer>> = {
        root: () => fine(`${root}\n`),
        view: () => newest,
        install: () => { put(args.at(-1)?.split('@')[1] ?? ''); return fine('added 1 package'); },
      };
      return await (answers[command] ?? usual[command])?.() ?? NO;
    },
    forget: () => { forgotten += 1; },
  };
  return await update({ wanted, version: '0.9.0', folder: folder(), data, npm, say: (line) => { said.push(line); }, halfway: () => { asked.push('from here to the end'); } });
}
const INSTALLED = 'install --global gripterm@';
const installs = (): readonly string[] => asked.filter((command) => command.startsWith('install'));
const onTheDisk = (): unknown => (JSON.parse(readFileSync(path.join(folder(), 'package.json'), 'utf8')) as { version: unknown }).version;

describe('the newest version', () => {
  it('is installed by its number, and the person hears what has changed', async () => {
    expect(await run(null)).toBe(0);
    expect(asked).toStrictEqual(['root --global', 'view gripterm version', 'from here to the end', `${INSTALLED}0.10.0`]);
    expect(said.at(-1)).toBe('Gripterm was 0.9.0 and is 0.10.0 now. Start it with: gripterm up');
    expect(forgotten).toBe(1);
  });

  it.each(['0.9.0', '0.8.12'])('is not installed when it is %s: there is something as new here already, and nobody goes back without wanting to', async (newest) => {
    expect(await run(null, fine(newest))).toBe(0);
    expect(said.at(-1)).toBe(`There is nothing newer. This is 0.9.0, and npm has ${newest}.`);
    expect([installs(), forgotten]).toStrictEqual([[], 1]);
  });

  it.each([['does not answer', NO], ['answers something else', fine('latest')]])('npm %s: that is said in its own words, and its log stays', async (_what, newest) => {
    expect(await run(null, newest)).toBe(1);
    expect(said.at(-1)).toBe(`npm does not say which version is the newest. Nothing was changed.\n${newest.said}`);
    expect([installs(), forgotten]).toStrictEqual([[], 0]);
  });
});

describe('a version that was named', () => {
  it.each([['back', '0.1.0', 'Gripterm was 0.9.0 and is 0.1.0 now. Start it with: gripterm up'], ['once more', '0.9.0', 'Gripterm 0.9.0 was installed again. Start it with: gripterm up']])('is installed: %s', async (_what, wanted, words) => {
    expect(await run(wanted)).toBe(0);
    expect(installs()).toStrictEqual([`${INSTALLED}${wanted}`]);
    expect([said.at(-1), asked.some((command) => command.startsWith('view'))]).toStrictEqual([words, false]);
  });

  it.each(['latest', '1.2', '1.2.3-beta', '^1.2.3', '1.2.3 & calc', '1.2.3\n'])('%j is none, and npm never hears of it', async (wanted) => {
    expect(await run(wanted)).toBe(2);
    expect(said).toStrictEqual([`"${wanted}" is not the number of a version. One is written like this: gripterm update 0.1.0`]);
    expect(asked).toStrictEqual([]);
  });
});

describe('nothing is touched', () => {
  it('while the window is open', async () => {
    const window = await onlyOne(data, () => undefined);
    expect(await run(null)).toBe(1);
    expect(said).toStrictEqual(['Gripterm is open. Close its window first, then update it.']);
    expect(asked).toStrictEqual([]);
    await window?.leave();
  });

  it('until a window that is being closed has gone', async () => {
    const window = await onlyOne(data, () => undefined);
    window?.goes();
    const updated = run(null);
    await new Promise((resolve) => { setTimeout(resolve, 150); });
    expect(asked).toStrictEqual([]);
    await window?.leave();
    expect(await updated).toBe(0);
  });

  it.runIf(ON_WINDOWS)('while a terminal runs in a window with another data folder: Windows does not let go of the library it runs in', async () => {
    const library = path.join(folder(), 'node_modules/node-pty/prebuilds/win32-x64/conpty.node');
    mkdirSync(path.dirname(library), { recursive: true });
    // Any program that runs holds its own file in the same way.
    copyFileSync(process.execPath, library);
    const terminal = spawn(library, ['-e', 'console.log("here"); setTimeout(() => {}, 20000)'], { windowsHide: true });
    await new Promise((resolve) => { terminal.stdout.once('data', resolve); });
    expect(await run(null)).toBe(1);
    expect(said).toStrictEqual(['A terminal of this Gripterm runs in another window, with another data folder. Close that window first, then update.']);
    expect(asked).toStrictEqual([]);
    terminal.kill();
    await new Promise((resolve) => { terminal.once('exit', resolve); });
    expect(await run(null)).toBe(0);
  });

  it('when npm has installed another copy than this one, or none', async () => {
    expect(await run(null, undefined, { root: () => fine(path.join(root, 'elsewhere')) })).toBe(1);
    expect(said).toStrictEqual([`npm did not install this copy of Gripterm and cannot update it: ${folder()}`]);
    expect(installs()).toStrictEqual([]);
  });

  it('when there is no npm', async () => {
    expect(await run(null, undefined, { root: () => ({ ok: false, out: '', said: "'npm' is not recognized" }) })).toBe(1);
    expect(said).toStrictEqual(["npm does not answer. Nothing was changed.\n'npm' is not recognized"]);
  });
});

describe('npm cannot install it', () => {
  it('and the version before is still there', async () => {
    expect(await run(null, undefined, { install: () => NO })).toBe(1);
    expect(said.at(-1)).toBe('npm could not install 0.10.0. Gripterm 0.9.0 is still here.\nnpm error network');
    expect([onTheDisk(), forgotten]).toStrictEqual(['0.9.0', 0]);
  });

  it('and has taken the one before away: it is asked for that one, and the person has nothing to do', async () => {
    let isFirst = true;
    const takes = (): Answer => { if (!isFirst) { put('0.9.0'); return fine('added 1 package'); } isFirst = false; rmSync(folder(), { recursive: true }); return NO; };
    expect(await run(null, undefined, { install: takes })).toBe(1);
    expect([installs(), said.at(-1)]).toStrictEqual([[`${INSTALLED}0.10.0`, `${INSTALLED}0.9.0`], 'npm could not install 0.10.0. Gripterm 0.9.0 is still here.\nnpm error network']);
  });

  it('and has taken the one before away: the person hears how to get it back', async () => {
    const takes = (): Answer => { rmSync(folder(), { recursive: true, force: true }); return NO; };
    expect(await run(null, undefined, { install: takes })).toBe(1);
    expect(said.at(-1)).toBe('npm could not install 0.10.0, and Gripterm 0.9.0 is gone. This brings it back:\n\n    npm.cmd install -g gripterm@0.9.0\n\nnpm error network');
  });

  it('where its folder belongs to the administrator the person hears the command that does it, if their system has one', async () => {
    const refuses = { install: (): Answer => ({ ok: false, out: '', said: 'npm error code EACCES' }) };
    await run(null, undefined, refuses);
    expect(said.at(-1)).toBe('npm could not install 0.10.0. Gripterm 0.9.0 is still here.\nnpm error code EACCES');
    says.now = { asAdministrator: 'sudo', npm: 'npm' };
    await run(null, undefined, refuses);
    says.now = OF_WINDOWS;
    expect(said.at(-1)).toBe('npm could not install 0.10.0. Gripterm 0.9.0 is still here. Its folder belongs to the administrator, so this does it:\n\n    sudo npm install -g gripterm@0.10.0\n\nnpm error code EACCES');
  });

  it('and says that all went well: what lies on the disk counts', async () => {
    expect(await run(null, undefined, { install: () => fine('up to date') })).toBe(1);
    expect(said.at(-1)).toContain('npm could not install 0.10.0. Gripterm 0.9.0 is still here.');
  });
});

it('nobody opens the window in the middle of it, and the person hears when it can be opened', async () => {
  let window: unknown;
  const slow = async (): Promise<Answer> => { window = await onlyOne(data, () => undefined); put('0.10.0'); return fine('added 1 package'); };
  expect(await run(null, undefined, { install: slow })).toBe(0);
  expect(window).toBeNull();
  expect(said.at(-2)).toBe('The window cannot be opened now. Try again when this is done.');
});

it('the next window finds its place free', async () => {
  await run(null);
  const next = await onlyOne(data, () => undefined);
  expect(next).not.toBeNull();
  await next?.leave();
});
