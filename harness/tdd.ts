import type { Memory } from './memory.ts';
import { PARTS, RULE_FILES, RULE_FOLDERS, partOf } from './map.ts';

export type Answer = { readonly kind: 'go' } | { readonly kind: 'ask' | 'stop'; readonly why: string };

const GO: Answer = { kind: 'go' };

export function isRule(file: string): boolean {
  return RULE_FILES.includes(file) || RULE_FOLDERS.some((folder) => file.startsWith(folder));
}

export function isTest(file: string): boolean {
  return file.endsWith('.test.ts');
}

/** Code that ships: anything with behaviour under the src folder of a part. */
export function isProduct(file: string): boolean {
  const part = partOf(file);
  return part !== null && file.startsWith(`${PARTS[part]?.folder ?? ''}/src/`) && /\.(?:ts|html)$/u.test(file) && !isTest(file) && !file.endsWith('.d.ts');
}

/** Tests of the same part that are red now, and whose text has not changed since they said so. */
function redTestsNear(file: string, memory: Memory, hashNow: (test: string) => string | null): readonly string[] {
  return Object.entries(memory.runs)
    .filter(([test, run]) => partOf(test) === partOf(file) && run.red.length > 0 && hashNow(test) === run.hash)
    .flatMap(([, run]) => run.red);
}

/** May the agent change this file now? */
export function mayWrite(file: string, memory: Memory, hashNow: (test: string) => string | null): Answer {
  if (isRule(file)) return { kind: 'ask', why: `${file} is one of the rules of this repository. Only the owner changes them.` };
  if (!isProduct(file) || memory.refactoring !== null || redTestsNear(file, memory, hashNow).length > 0) return GO;
  return {
    kind: 'stop',
    why: `No red test in "${partOf(file) ?? ''}", so ${file} may not change yet. Write the test first and see it fail (it runs by itself after you save it), then come back. Reshaping code without new behaviour: node harness/refactor.ts "why".`,
  };
}
