import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Npm } from './npm.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CODEX, answerFor, handsOf, realAgents } from './real-agents.ts';
import { ON_A_MAC, commandIn, installedIn } from './this-system.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-package-')));
const folder = path.join(root, 'work');
const npm = new Npm(root, { npm_config_offline: 'true' });
/** The command npm has made, as a console finds it. */
const command = commandIn(npm.programs);
let agents: Agents;
let said = '';

beforeAll(async () => {
  mkdirSync(folder);
  agents = await realAgents(root, [folder]);
  said = await npm.run('install', '--global', await npm.pack());
});
afterAll(() => {
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

it('npm installs the package without the network, has nothing to warn of, and fetches nothing beside it', () => {
  expect(said).toMatch(/added 1 package/u);
  expect(said).not.toMatch(/warn/iu);
  expect(readdirSync(installedIn(npm.programs)).filter((name) => !name.startsWith('.'))).toStrictEqual(['gripterm']);
});

it('the command npm has made says which version it is', () => {
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  expect(execFileSync(`${command} --version`, { shell: true, encoding: 'utf8' })).toMatch(new RegExp(String.raw`^gripterm \d+\.\d+\.\d+ \(${commit}\+?\)\r?\n$`, 'u'));
});

it.runIf(!ON_A_MAC)('puts itself on the desktop, and from there the window opens too', async () => {
  const desktop = path.join(root, 'desktop');
  mkdirSync(desktop);
  expect(execFileSync(`${command} shortcut`, { shell: true, encoding: 'utf8', cwd: folder, env: { ...process.env, GRIPTERM_DESKTOP: desktop } })).toContain('Gripterm is on your desktop now');
  const clicked = `start "" /wait "${path.join(desktop, 'Gripterm.lnk')}" & rem`;
  const window = await OpenedWindow.open({ data: path.join(root, 'from the desktop'), folder, env: agents.env, command: clicked });
  try {
    expect(await window.page.locator('g-new-terminal [name=folder]').inputValue()).toBe(folder);
    expect(await window.close()).toStrictEqual({ asked: false, code: 0 });
  } finally {
    await window.end();
  }
});

it('and opens the window with a real agent in it', async () => {
  const window = await OpenedWindow.open({ data: path.join(root, 'data'), folder, env: agents.env, command });
  try {
    await window.newTerminal({ name: 'one', agent: CODEX.title });
    await expect.poll(async () => await window.kind('one'), SOON).toBe('idle');
    await handsOf(window, CODEX, 'one').say('answer');
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('one'));
    // Until its turn is over the window asks whether it may close.
    await expect.poll(async () => await window.kind('one'), SOON).toBe('idle');
    expect(await window.close()).toStrictEqual({ asked: false, code: 0 });
  } finally {
    await window.end();
  }
});
