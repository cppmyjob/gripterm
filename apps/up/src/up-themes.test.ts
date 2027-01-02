import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ThemesLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { here } from './system/here';
import { type TestPage, begin, chooses, finish, home, openPage, start, windows } from './testing/started';

const SOON = { timeout: 40_000 };
beforeEach(begin);
afterEach(finish);

const themes = (page: TestPage): ThemesLetter | undefined => page.heard.findLast((letter) => letter.kind === 'themes');
/** Which one the window has, and its paper. */
const looks = (page: TestPage): unknown => [themes(page)?.choice.id, themes(page)?.look.window.base];
/** The page as the browser gets it. */
const html = async (): Promise<string> => await (await fetch(new URL('/', windows.at(-1)?.address))).text();

it('the window has the theme the person has chosen, every page of it, and the next time from the first moment on', async () => {
  const first = start();
  const [page, other] = [await openPage(), await openPage()];
  await expect.poll(() => looks(other), SOON).toStrictEqual(['gripterm', '#10191e']);
  expect(await html()).toContain('<html style="--base:#10191e;');
  const text = '{"name":"My evening","background":"#1c1724","foreground":"#ece6f2"}';
  expect((await page.question({ kind: 'add-theme', text, called: 'x' })).told).toStrictEqual({ kind: 'add-theme', id: 'my-evening', taken: null });
  await expect.poll(() => looks(other), SOON).toStrictEqual(['my-evening', '#1c1724']);
  page.write({ kind: 'look', theme: { kind: 'ready', id: 'graphite' } });
  await expect.poll(() => looks(other), SOON).toStrictEqual(['graphite', '#1b1b1c']);
  page.write({ kind: 'look', theme: { kind: 'own', id: 'my-evening' } });
  page.write({ kind: 'look', font: 'Hack' });
  await expect.poll(() => other.heard.findLast((letter) => letter.kind === 'settings')?.settings.font, SOON).toBe('Hack');
  windows[0]?.end(0);
  await first;
  void start();
  await expect.poll(() => windows.length, SOON).toBe(2);
  expect(await html()).toContain('<html style="--base:#1c1724;');
  const again = await openPage();
  await expect.poll(() => looks(again), SOON).toStrictEqual(['my-evening', '#1c1724']);
});

it('a theme somebody lays into the folder comes to the window while it is open, and can be given away again', async () => {
  void start();
  const page = await openPage();
  mkdirSync(path.join(home, 'data/themes'), { recursive: true });
  const text = '{"name":"High noon","background":"#fff","foreground":"#123456"}';
  writeFileSync(path.join(home, 'data/themes/noon.json'), text);
  await expect.poll(() => themes(page)?.all.at(-1)?.name, SOON).toBe('High noon');
  mkdirSync(path.join(home, 'chosen'));
  const file = path.join(home, 'chosen', 'high-noon.json');
  const { told } = await page.question({ kind: 'give-away', what: { kind: 'own', id: 'noon' } });
  expect(told).toMatchObject({ kind: 'give-away', path: expect.stringMatching(/high-noon\.json$/u) as string });
  expect([chooses.at(-1), readFileSync(file, 'utf8')]).toStrictEqual([home, text]);
});

it('a workflow is given away in the same way, and a theme that is taken away goes to the bin with its file', async () => {
  const bin = vi.spyOn(here, 'recycle').mockImplementation(async (file) => { rmSync(file); return await Promise.resolve(null); });
  void start();
  const page = await openPage();
  await page.ask({ kind: 'add-workflow', text: '{"name":"Our shop","stages":["Plan"]}' });
  mkdirSync(path.join(home, 'chosen'));
  await page.question({ kind: 'give-away', what: { kind: 'workflow', id: 'our-shop' } });
  expect(JSON.parse(readFileSync(path.join(home, 'chosen/our-shop.json'), 'utf8'))).toMatchObject({ name: 'Our shop' });
  await page.question({ kind: 'add-theme', text: '{"name":"Noon","background":"#fff","foreground":"#000"}', called: 'x' });
  expect((await page.question({ kind: 'drop-theme', id: 'noon' })).refused).toBeNull();
  expect([bin.mock.calls.map(([file]) => path.basename(file)), existsSync(path.join(home, 'data/themes/noon.json'))]).toStrictEqual([['noon.json'], false]);
  await expect.poll(() => looks(page), SOON).toStrictEqual(['gripterm', '#10191e']);
  bin.mockRestore();
});
