import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { ON_A_MAC } from './this-system.ts';
import { see } from './unseen-desktop.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-themes-')));
const folder = path.join(root, 'work');
const data = path.join(root, 'data');
const desktop = `gripterm-themes-${process.pid}`;
let window: OpenedWindow;
async function open(): Promise<void> {
  const now = await OpenedWindow.open({ data, folder, env: process.env as Record<string, string>, ...(ON_A_MAC ? {} : { desktop }) });
  window = now;
}

beforeAll(async () => {
  mkdirSync(folder);
  await open();
  await window.page.keyboard.press('Control+,');
});
afterAll(async () => {
  await window.end();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

/** What the person sees: the paper of the window, that of a terminal, and for which paper the browser draws its own parts. */
const papers = async (): Promise<unknown> => await window.page.evaluate(`(() => {
  const paper = (place) => getComputedStyle(document.querySelector(place)).backgroundColor;
  return [paper('body'), paper('.xterm .xterm-scrollable-element'), getComputedStyle(document.documentElement).colorScheme];
})()`);
const press = async (words: string): Promise<void> => { await window.page.locator('g-settings button', { hasText: words }).first().click(); };
const chosen = async (): Promise<readonly string[]> => await window.page.locator('g-themes [aria-pressed=true]').allInnerTexts();
const written = (name: string): Readonly<Record<string, unknown>> => JSON.parse(readFileSync(path.join(data, 'themes', `${name}.json`), 'utf8')) as Readonly<Record<string, unknown>>;

it('the whole window is another one as soon as a theme is chosen, and the next window comes with it', async () => {
  await press('Day');
  await expect.poll(papers, SOON).toStrictEqual(['rgb(252, 253, 253)', 'rgb(252, 253, 253)', 'light']);
  await window.close();
  await open();
  // Before the page has heard a word: this is what the browser gets.
  expect(await window.page.evaluate("fetch('/').then((answer) => answer.text())")).toContain('<html style="--base:#fcfdfd;');
  await expect.poll(papers, SOON).toStrictEqual(['rgb(252, 253, 253)', 'rgb(252, 253, 253)', 'light']);
  await window.page.keyboard.press('Control+,');
  expect(await chosen()).toStrictEqual([expect.stringContaining('Day')]);
});

it('a scheme as it stands in the settings of Windows Terminal is a theme as soon as it is pasted', async () => {
  const { page } = window;
  await press('Import');
  await page.locator('g-bring-themes textarea').fill('{\n  // mine\n  "name": "Night: one",\n  "background": "#101820",\n  "foreground": "#E0E6EA",\n  "purple": "#C79BE6",\n}');
  await expect.poll(papers, SOON).toStrictEqual(['rgb(16, 24, 32)', 'rgb(16, 24, 32)', 'dark']);
  expect([await chosen(), readdirSync(path.join(data, 'themes'))]).toStrictEqual([[expect.stringContaining('Night: one')], ['night-one.json']]);
});

it('the person makes one of their own, and it is written down while they choose', async () => {
  const { page } = window;
  await press('Make your own');
  await page.keyboard.type('My evening');
  const paper = page.locator('g-make-theme').getByLabel('Paper in digits');
  await paper.fill('1c1724');
  await paper.press('Tab');
  await expect.poll(papers, SOON).toStrictEqual(['rgb(28, 23, 36)', 'rgb(28, 23, 36)', 'dark']);
  await press('Done');
  await expect.poll(chosen, SOON).toStrictEqual([expect.stringContaining('My evening')]);
  const [name = ''] = readdirSync(path.join(data, 'themes')).filter((one) => one.startsWith('my-'));
  expect(written(path.parse(name).name)).toMatchObject({ name: 'My evening', background: '#1c1724', foreground: '#e0e6ea', purple: '#c79be6' });
});

it.runIf(!ON_A_MAC)('somebody else gets it as a file, in a folder that the person chooses in a window of the system. Whoever thinks better of it hears nothing', async () => {
  await press('Export');
  await window.page.locator('g-menu button', { hasText: 'Save as a file' }).click();
  await expect.poll(async () => await see(desktop), SOON).toStrictEqual(['Folder for the file', 'Gripterm']);
  await see(desktop, 'cancel');
  await expect.poll(async () => await see(desktop), SOON).toStrictEqual(['Gripterm']);
  expect(await window.page.locator('g-themes .note').count()).toBe(0);
});
