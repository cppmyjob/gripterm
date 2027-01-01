import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lay, openPage, page } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';

const USUAL = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><rect width='32'/></svg>";
const WAITS = { kind: 'waiting', about: null } as const;
let icon: HTMLLinkElement;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  icon = Object.assign(document.createElement('link'), { rel: 'icon' });
  icon.setAttribute('href', USUAL);
  document.head.append(icon);
  await openPage();
});
afterEach(() => {
  page.destroy();
  icon.remove();
  vi.useRealTimers();
});

/** What is drawn on the icon over the usual one. */
const number = (): string | null => /^data:image\/svg\+xml,<svg xmlns='http:\/\/www\.w3\.org\/2000\/svg'><rect width='32'\/><circle .*<text [^>]*>(?<words>[^<]*)<\/text><\/svg>$/u.exec(icon.getAttribute('href') ?? '')?.groups?.words ?? null;
const many = (count: number): Parameters<typeof lay>[0] => Array.from({ length: count }, (_, place) => (place % 2 === 0 ? terminal(place + 1, WAITS) : marked(place + 1, 'asks')));

it('the icon and the title of the window say how many wait, and are the usual ones when nobody does', async () => {
  const seen: unknown[] = [];
  for (const count of [0, 1, 9, 10, 0]) {
    await lay([...many(count), marked(20, 'unseen')]);
    seen.push([document.title, number(), icon.getAttribute('href') === USUAL]);
  }
  expect(seen).toStrictEqual([['Gripterm', null, true], ['(1) Gripterm', '1', false], ['(9) Gripterm', '9', false], ['(10) Gripterm', '9+', false], ['Gripterm', null, true]]);
});

it('the number stands in the colours that the window has', async () => {
  const { style } = document.documentElement;
  style.setProperty('--wait', '#123456');
  style.setProperty('--base', '#abcdef');
  await lay(many(1));
  expect(["r='11.5' fill='%23123456'/>", "font-size='20' fill='%23abcdef'>"].map((one) => icon.getAttribute('href')?.includes(one))).toStrictEqual([true, true]);
  for (const name of ['--wait', '--base']) style.removeProperty(name);
});
