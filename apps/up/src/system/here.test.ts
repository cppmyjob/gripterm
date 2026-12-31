import { expect, it } from 'vitest';
import { whyNotHere } from './here';

it('Gripterm knows on which computers it runs, and says so on every other one', () => {
  expect([whyNotHere('win32', 'x64'), whyNotHere('darwin', 'arm64'), whyNotHere('darwin', 'x64')]).toStrictEqual([null, null, null]);
  expect(whyNotHere('linux', 'x64')).toBe('Gripterm runs on Windows and macOS.');
  expect(whyNotHere('win32', 'arm64')).toBe('Gripterm has no terminals for Windows on this processor (arm64).');
  expect(whyNotHere()).toBeNull();
});
