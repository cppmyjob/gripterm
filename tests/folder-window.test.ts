import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { activeFor, mayComeToTheFront, see } from './unseen-desktop.ts';
import { ON_A_MAC } from './this-system.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const TITLE = 'Folder for the new terminal';

/** By its full name, as Windows tells it. The folder for such things may be known by a short one. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-folder-')));
/** With everything in its name that could be taken for something else on the way. */
const folder = path.join(root, "\u043F\u0430\u043F\u043A\u0430 \u4F60 & it's $(1)");
const desktop = `gripterm-${process.pid}`;
let window: OpenedWindow;

beforeAll(async () => {
  if (ON_A_MAC) return;
  mkdirSync(folder);
  window = await OpenedWindow.open({ data: path.join(root, 'data'), folder: root, env: process.env as Record<string, string>, desktop });
});
afterAll(async () => {
  if (!ON_A_MAC) await window.end();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const written = async (): Promise<string> => await window.page.locator('[name=folder]').inputValue();
async function browse(): Promise<void> {
  await window.page.getByRole('button', { name: 'Browse' }).click();
  // It lies over Gripterm, and Gripterm can be used meanwhile.
  await expect.poll(async () => await see(desktop), SOON).toStrictEqual([TITLE, 'Gripterm']);
}

it.runIf(!ON_A_MAC)('Browse opens the window of Windows at the folder that is written, and what is chosen there is written then', async () => {
  await window.page.locator('[name=folder]').fill(`"${folder}"`);
  await browse();
  await see(desktop, 'ok');
  await expect.poll(written, SOON).toBe(folder);
});

it.runIf(!ON_A_MAC).each(['ok', 'cancel'] as const)('gives the place in front back to Gripterm after "%s". It would go with the window otherwise, and Gripterm would lie behind the windows of others', async (press) => {
  await browse();
  expect(await activeFor(desktop, 'Gripterm')).toBe(TITLE);
  await see(desktop, press);
  await expect.poll(async () => await see(desktop), SOON).toStrictEqual(['Gripterm']);
  // Now and then Windows lets nobody come to the front, and then nobody can tell whether it was tried.
  const isGivenBack = await activeFor(desktop, 'Gripterm') === 'Gripterm';
  expect(isGivenBack || !await mayComeToTheFront(desktop, 'Gripterm')).toBe(true);
});

it.runIf(!ON_A_MAC).each([['a file', path.join(root, 'a file.txt')], ['nothing that is there', path.join(root, 'nowhere')], ['no path at all', '?:*|']])('opens too when %s is written there', async (_what, place) => {
  writeFileSync(path.join(root, 'a file.txt'), '');
  await window.page.locator('[name=folder]').fill(place);
  await browse();
  await see(desktop, 'cancel');
  await expect.poll(async () => await see(desktop), SOON).toStrictEqual(['Gripterm']);
  expect(await written()).toBe(place);
});

it.runIf(!ON_A_MAC)('nothing changes when the person thinks better of it', async () => {
  await window.page.locator('[name=folder]').fill(folder);
  await browse();
  await see(desktop, 'cancel');
  await expect.poll(async () => await see(desktop), SOON).toStrictEqual(['Gripterm']);
  expect([await written(), await window.page.locator('form [role=alert]').count()]).toStrictEqual([folder, 0]);
});

it.runIf(!ON_A_MAC)('goes with the window of Gripterm', async () => {
  await browse();
  expect(await window.close()).toMatchObject({ code: 0 });
  await expect.poll(async () => await see(desktop), SOON).toStrictEqual([]);
});
