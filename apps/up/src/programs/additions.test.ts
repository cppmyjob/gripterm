import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { layAdditions } from './additions';

let root = '';
const at = (way: string): string => path.join(root, way);
const write = (way: string, text: string): void => { mkdirSync(path.dirname(at(way)), { recursive: true }); writeFileSync(at(way), text); };
const lines: string[] = [];
const lays = (): readonly (readonly [string, string])[] => [...layAdditions(at('program/mods'), at('data'), { write: (line) => { lines.push(line); } })];
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'gripterm-mods-'));
  lines.length = 0;
});
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

it('lies in the data folder with everything in it, for each agent that has one. What the program of the agent lays there stays', () => {
  write('program/mods/one/plugin.json', '{}');
  write('program/mods/one/hooks/register.js', 'first');
  write('program/mods/another/plugin.json', '{"b":1}');
  write('program/mods/a note.txt', 'none');
  const folders = [['another', at('data/mods/another')], ['one', at('data/mods/one')]];
  expect([...lays()].toSorted(([one], [other]) => one.localeCompare(other))).toStrictEqual(folders);
  write('data/mods/one/types/index.d.ts', 'its own');
  const before = statSync(at('data/mods/one/plugin.json')).mtimeMs;
  write('program/mods/one/hooks/register.js', 'second');
  lays();
  expect(['plugin.json', 'hooks/register.js', 'types/index.d.ts'].map((file) => readFileSync(at(`data/mods/one/${file}`), 'utf8'))).toStrictEqual(['{}', 'second', 'its own']);
  expect([statSync(at('data/mods/one/plugin.json')).mtimeMs, existsSync(at('data/mods/a note.txt')), lines]).toStrictEqual([before, false, []]);
});

it('is missed by the one agent whose folder cannot be written, and the log says so. Without any there is none', () => {
  expect(lays()).toStrictEqual([]);
  write('program/mods/one/plugin.json', '{}');
  write('program/mods/another/plugin.json', '{}');
  write('data/mods/one', 'somebody has put a file here');
  expect(lays()).toStrictEqual([['another', at('data/mods/another')]]);
  expect(lines).toStrictEqual([expect.stringMatching(/^the addition for one could not be put into its folder: /u)]);
});
