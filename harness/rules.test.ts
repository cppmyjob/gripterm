import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ruleFiles } from './rules.ts';

let root = '';
beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), 'gripterm-rules-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

function put(file: string): void {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), '');
}

describe('the files that are rules', () => {
  it('finds them at the root, inside a part and in the folders of rules', () => {
    ['CLAUDE.md', 'apps/up/tsconfig.json', 'harness/deep/map.ts', 'README.md', 'apps/up/src/bin.ts'].forEach(put);
    expect(ruleFiles(root)).toStrictEqual(['CLAUDE.md', 'apps/up/tsconfig.json', 'harness/deep/map.ts']);
  });

  it('does not stumble over a folder of rules that is not there', () => {
    expect(ruleFiles(root)).toStrictEqual([]);
  });

  it('leaves out the memory of the guards, which changes all the time', () => {
    put('.harness/memory.json');
    expect(ruleFiles(root)).toStrictEqual([]);
  });
});
