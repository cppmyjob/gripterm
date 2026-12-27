import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PARTS } from './map.ts';
import { ROOT } from './memory.ts';

const read = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');
const there = (file: string): boolean => existsSync(path.join(ROOT, file));

const text = read('CLAUDE.md');
const lint = read('eslint.config.mjs');
const rows = [...text.matchAll(/^\| (?!Rule|-)(.+?) \| (.+?) \|$/gmu)].map(([, rule, held]) => ({ rule: rule ?? '', guards: [...(held ?? '').matchAll(/`([^`]+)`/gu)].map(([, guard]) => guard ?? '') }));

const rulesByFolder = readdirSync(path.join(ROOT, '.claude/rules')).map((name) => `.claude/rules/${name}`);
const skills = readdirSync(path.join(ROOT, '.claude/skills')).map((name) => `.claude/skills/${name}/SKILL.md`);

describe('CLAUDE.md', () => {
  it('names a guard for every rule, and the guard exists', () => {
    expect(rows.length).toBeGreaterThan(0);
    const empty = rows.filter(({ guards }) => guards.length === 0 || !guards.every((guard) => (guard.startsWith('harness/') ? there(guard) : lint.includes(`'${guard}'`))));
    expect(empty).toStrictEqual([]);
  });

  it('tells about every part of the map', () => {
    const untold = Object.values(PARTS).map((part) => part.folder.replace(/^agents\/.*/u, 'agents/<name>')).filter((folder) => !text.includes(folder));
    expect(untold).toStrictEqual([]);
  });

  it('stays short enough to be read whole in every session', () => {
    expect(text.split('\n').length).toBeLessThan(80);
  });
});

describe('everything an agent is told', () => {
  it('points only to documents that are there', () => {
    const lost = ['CLAUDE.md', ...rulesByFolder, ...skills].flatMap((file) => [...read(file).matchAll(/`(docs\/[\w./-]+)`/gu)].map(([, target]) => target ?? '').filter((target) => !there(target)).map((target) => `${file} -> ${target}`));
    expect(lost).toStrictEqual([]);
  });

  it('is tied to folders that are there, when it is tied to folders', () => {
    const lost = rulesByFolder.flatMap((file) => {
      const folders = [...read(file).matchAll(/^ {2}- "([\w./-]+?)\/\*\*"$/gmu)].map(([, folder]) => folder ?? '');
      return folders.length === 0 ? [`${file}: no folders`] : folders.filter((folder) => !there(folder)).map((folder) => `${file} -> ${folder}`);
    });
    expect(lost).toStrictEqual([]);
  });
});
