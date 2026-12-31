import { exec } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Npm } from './npm.ts';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CODEX, answerFor, handsOf, realAgents } from './real-agents.ts';
import { Registry } from './registry.ts';
import { commandIn } from './this-system.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-newer-')));
const folder = path.join(root, 'work');
const data = path.join(root, 'data');
const temp = path.join(root, 'temp');
let agents: Agents;
let registry: Registry;
let npm: Npm;
let env: Readonly<Record<string, string>> = {};
let files: Readonly<Record<string, string>> = {};

beforeAll(async () => {
  for (const each of [folder, temp]) mkdirSync(each);
  agents = await realAgents(root, [folder]);
  registry = await Registry.open();
  npm = new Npm(root, { npm_config_registry: registry.address });
  // What npm leaves behind after a failure goes with everything else.
  env = { ...agents.env, ...npm.env, GRIPTERM_HOME: data, TEMP: temp, TMP: temp };
  files = Object.fromEntries(await Promise.all(['1.0.0', '1.1.0', '1.2.0', '1.3.0'].map(async (version) => [version, await npm.pack(version)] as const)));
  registry.publish('1.0.0', files['1.0.0'] ?? '');
  await npm.run('install', '--global', 'gripterm');
});
afterAll(async () => {
  agents.close();
  await registry.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

/** The command npm has made, as a console finds it. */
const command = (): string => commandIn(npm.programs);
async function gripterm(words: string, home = data): Promise<{ readonly code: number; readonly says: string }> {
  return await new Promise((resolve) => {
    exec(`${command()} ${words}`, { env: { ...env, GRIPTERM_HOME: home }, cwd: folder, windowsHide: true }, (error, out, complaints) => { resolve({ code: error === null ? 0 : Number(error.code), says: `${out}${complaints}` }); });
  });
}
const says = (words: string): unknown => expect.stringContaining(words);

it('nothing is replaced under a window that is open, whichever data folder it has', async () => {
  const window = await OpenedWindow.open({ data, folder, env, command: command() });
  try {
    await window.newTerminal({ name: 'one', agent: CODEX.title });
    await expect.poll(async () => await window.kind('one'), SOON).toBe('idle');
    await handsOf(window, CODEX, 'one').say('answer');
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('one'));
    registry.publish('1.1.0', files['1.1.0'] ?? '');
    expect(await gripterm('update')).toStrictEqual({ code: 1, says: says('Gripterm is open. Close its window first, then update it.') });
    expect(await gripterm('update', path.join(root, 'other'))).toStrictEqual({ code: 1, says: says('A terminal of this Gripterm runs in another window') });
    await window.close();
  } finally {
    await window.end();
  }
});

it('a version that has just come out is found at once, twice in a row', async () => {
  expect(await gripterm('update')).toStrictEqual({ code: 0, says: says('Gripterm was 1.0.0 and is 1.1.0 now.') });
  registry.publish('1.2.0', files['1.2.0'] ?? '');
  expect(await gripterm('update')).toStrictEqual({ code: 0, says: says('Gripterm was 1.1.0 and is 1.2.0 now.') });
});

it('the list and the conversations are still there in the new version', async () => {
  const window = await OpenedWindow.open({ data, folder, env, command: command() });
  try {
    await window.page.keyboard.press('Control+,');
    await expect.poll(async () => await window.page.locator('g-settings footer').innerText(), SOON).toContain('Gripterm 1.2.0');
    await window.page.keyboard.press('Escape');
    expect(await window.names()).toStrictEqual(['one']);
    await expect.poll(async () => await window.screen(), SOON).toContain(answerFor('one'));
    await window.close();
  } finally {
    await window.end();
  }
});

it('nobody goes back without naming the version', async () => {
  registry.newest = '1.0.0';
  expect(await gripterm('update')).toStrictEqual({ code: 0, says: says('There is nothing newer. This is 1.2.0, and npm has 1.0.0.') });
  expect(await gripterm('update 1.1.0')).toStrictEqual({ code: 0, says: says('Gripterm was 1.2.0 and is 1.1.0 now.') });
  expect(await gripterm('--version')).toStrictEqual({ code: 0, says: says('gripterm 1.1.0 (') });
});

it('a version that is spoiled on its way, and a network that is gone: it is said, and the old version goes on working', async () => {
  registry.publish('1.3.0', files['1.3.0'] ?? '', { spoiled: true });
  expect(await gripterm('update')).toStrictEqual({ code: 1, says: says('npm could not install 1.3.0. Gripterm 1.1.0 is still here.') });
  await registry.close();
  expect(await gripterm('update')).toStrictEqual({ code: 1, says: says('npm does not say which version is the newest. Nothing was changed.') });
  expect(await gripterm('--version')).toStrictEqual({ code: 0, says: says('gripterm 1.1.0 (') });
});
