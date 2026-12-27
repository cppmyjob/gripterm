import { expect, it } from 'vitest';
import { tooOld } from './node-version';

it.each([
  ['20.20.2', 'Gripterm needs Node 22 or newer, and this is Node 20.20.2. Get a newer one at https://nodejs.org and try again.'],
  ['8.0.0', 'Gripterm needs Node 22 or newer, and this is Node 8.0.0. Get a newer one at https://nodejs.org and try again.'],
  ['22.0.0', null],
  ['26.15.1', null],
])('Node %s', (version, why) => {
  expect(tooOld(version)).toBe(why);
});
