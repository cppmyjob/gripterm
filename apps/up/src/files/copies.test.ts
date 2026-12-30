import { mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { copies, tidyCopies } from './copies';

const PNG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3]);
let folder = '';
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-copies-')); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });
const place = (): string => path.join(folder, 'pictures');

it('a picture from another program is kept as it is, under a name of its own that is one word for an agent', async () => {
  const told = [];
  for (const name of ['Screenshot 2026-12-30 (2).jpg', '..\\..\\my "cart".png']) told.push(await copies(folder).copy({ name, data: PNG.toString('base64') }));
  const paths = told.map((one) => ('path' in one ? one.path : ''));
  expect(paths.map((one) => path.relative(place(), one))).toStrictEqual([expect.stringMatching(/^Screenshot-2026-12-30-2--[\da-f]{6}\.png$/u), expect.stringMatching(/^my-cart--[\da-f]{6}\.png$/u)]);
  expect(readFileSync(paths[0] ?? '').equals(PNG)).toBe(true);
});

it('what is no picture for an agent is refused, whatever it is called', async () => {
  expect(await copies(folder).copy({ name: 'a.png', data: Buffer.from('BM a picture of another kind').toString('base64') })).toStrictEqual({ refused: 'An agent can look at a picture that is a PNG, JPEG, GIF or WebP. This one is something else.' });
});

it('they are thrown away after a month, and nothing else is', async () => {
  await copies(folder).copy({ name: 'old.png', data: PNG.toString('base64') });
  const [old = ''] = readdirSync(place());
  const monthAgo = new Date(Date.now() - 31 * 86_400_000);
  utimesSync(path.join(place(), old), monthAgo, monthAgo);
  await copies(folder).copy({ name: 'new.png', data: PNG.toString('base64') });
  writeFileSync(path.join(folder, 'log.txt'), '');
  utimesSync(path.join(folder, 'log.txt'), monthAgo, monthAgo);
  await tidyCopies(folder);
  await tidyCopies(path.join(folder, 'nowhere'));
  expect([readdirSync(place()), readdirSync(folder)]).toStrictEqual([[expect.stringMatching(/^new-/u)], ['log.txt', 'pictures']]);
});
