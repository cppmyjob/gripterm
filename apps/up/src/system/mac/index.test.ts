import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { MAC } from '.';

it('a Mac has its own places, names and keys', async () => {
  expect(MAC.dataFolder({}, '/me').replaceAll('\\', '/')).toBe('/me/Library/Application Support/Gripterm');
  expect([MAC.endings({}), MAC.newKeys().from('\r'), MAC.consoleBuild()]).toStrictEqual([[''], '\r', null]);
  const none = MAC.tortoises({});
  expect([await none.nameFor('git'), await none.login(), await none.open('git', '/work')]).toStrictEqual([null, null, { refused: 'There is no such program for a Mac.' }]);
  expect(await MAC.toFront(1, {})).toBe(false);
  expect([typeof MAC.folders({}, '').ask, typeof MAC.elsewhere({}).open]).toStrictEqual(['function', 'function']);
});

it('a folder has one name, whichever way somebody has come to it. One that is not there keeps the name it was given', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'gripterm-name-'));
  expect([MAC.oneName(path.join(folder, '..', path.basename(folder))), MAC.oneName('/no/such/folder')]).toStrictEqual([MAC.oneName(folder), '/no/such/folder']);
  rmSync(folder, { recursive: true });
});
