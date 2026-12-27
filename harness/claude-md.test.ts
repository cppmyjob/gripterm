import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { PARTS } from './map.ts';
import { ROOT } from './memory.ts';

const text = readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
const lint = readFileSync(path.join(ROOT, 'eslint.config.mjs'), 'utf8');
const rows = [...text.matchAll(/^\| (?!Rule|-)(.+?) \| (.+?) \|$/gmu)].map(([, rule, held]) => ({ rule: rule ?? '', guards: [...(held ?? '').matchAll(/`([^`]+)`/gu)].map(([, guard]) => guard ?? '') }));

it('names a guard for every rule, and the guard exists', () => {
  expect(rows.length).toBeGreaterThan(0);
  const empty = rows.filter(({ guards }) => guards.length === 0 || !guards.every((guard) => (guard.startsWith('harness/') ? existsSync(path.join(ROOT, guard)) : lint.includes(`'${guard}'`))));
  expect(empty).toStrictEqual([]);
});

it('tells about every part of the map', () => {
  const untold = Object.values(PARTS).map((part) => part.folder.replace(/^agents\/.*/u, 'agents/<name>')).filter((folder) => !text.includes(folder));
  expect(untold).toStrictEqual([]);
});

it('stays short enough to be read whole', () => {
  expect(text.split('\n').length).toBeLessThan(100);
});
