import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { USUAL_SETTINGS } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsFile } from './settings-file';

let folder = '';
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-settings-')); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

const NOW = 5000;
const file = (): string => path.join(folder, 'settings.json');
const read = (): ReturnType<SettingsFile['read']> => new SettingsFile(folder).read(NOW);

it('the first time everything has its usual size, and nothing is written', () => {
  expect(read()).toStrictEqual({ settings: USUAL_SETTINGS, putAside: null });
  expect(existsSync(file())).toBe(false);
});

it('what was chosen is there the next time, also when that was in 0.1.3: there nobody could choose yet how Markdown opens', () => {
  const chosen = { terminalText: 18, rest: 120, files: { open: true, width: 700 } };
  writeFileSync(file(), JSON.stringify(chosen));
  expect(read()).toStrictEqual({ settings: { ...chosen, markdown: 'text' }, putAside: null });
  const now = { ...chosen, markdown: 'read' } as const;
  new SettingsFile(folder).write(now);
  expect(read()).toStrictEqual({ settings: now, putAside: null });
});

it('a file of another version is good too: what it does not say is as usual, and what we do not know stays in it', () => {
  writeFileSync(file(), '{"terminalText":18,"colour":"blue"}');
  const settings = new SettingsFile(folder);
  expect(settings.read(NOW)).toMatchObject({ settings: { terminalText: 18, rest: 100, files: { open: false, width: 620 } }, putAside: null });
  settings.write({ ...USUAL_SETTINGS, terminalText: 19 });
  expect(JSON.parse(readFileSync(file(), 'utf8'))).toStrictEqual({ ...USUAL_SETTINGS, terminalText: 19, colour: 'blue' });
});

describe('a file nobody can read', () => {
  it.each([
    ['not JSON', '{'],
    ['not a set of names', '[14, 100]'],
    ['a size nobody can choose', '{"terminalText":400}'],
    ['a word where a number belongs', '{"rest":"large"}'],
    ['Markdown that opens in a way nobody knows', '{"markdown":"pretty"}'],
  ])('%s: is put aside and not lost, and the sizes are the usual ones', (_what, text) => {
    writeFileSync(file(), text);
    const { settings, putAside } = read();
    expect([settings, putAside]).toStrictEqual([USUAL_SETTINGS, path.join(folder, `settings.unreadable-${NOW}.json`)]);
    expect([readFileSync(putAside ?? '', 'utf8'), existsSync(file())]).toStrictEqual([text, false]);
  });
});
