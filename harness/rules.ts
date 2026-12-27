import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { RULE_FILES, RULE_FOLDERS } from './map.ts';
import { type Memory, ROOT, hashOf } from './memory.ts';

/** Every file that is a rule right now, except the memory of the guards, which changes all the time. */
export function ruleFiles(root = ROOT): readonly string[] {
  const there = (name: string): boolean => existsSync(path.join(root, name));
  const inside = RULE_FOLDERS.filter((folder) => folder !== '.harness/' && there(folder)).flatMap((folder) =>
    readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')));
  return [...RULE_FILES.filter(there), ...inside];
}

/** Rules whose text is not the one the owner said yes to. */
export function changedRules(memory: Memory): readonly string[] {
  const present = new Set(ruleFiles());
  const gone = Object.keys(memory.approved).filter((file) => !present.has(file) && memory.approved[file] !== 'deleted');
  return [...[...present].filter((file) => memory.approved[file] !== hashOf(file)), ...gone];
}
