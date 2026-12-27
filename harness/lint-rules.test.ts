import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ESLint } from 'eslint';
import { expect, it } from 'vitest';
import { ROOT } from './memory.ts';

/**
 * The names of the rules agreed with the owner, for code and for tests.
 *
 * A set of 237 rules once lost more than half of itself on the way to a new
 * configuration, and nothing said so. This list is what says so now.
 */
const agreed = JSON.parse(readFileSync(path.join(ROOT, 'harness/lint-rules.json'), 'utf8')) as Readonly<Record<string, readonly string[]>>;

async function missing(file: string, names: readonly string[]): Promise<readonly string[]> {
  const config: unknown = await new ESLint({ cwd: ROOT }).calculateConfigForFile(path.join(ROOT, file));
  const { rules } = config as { readonly rules: Readonly<Record<string, unknown>> };
  return names.filter((name) => {
    const setting = rules[name];
    const level: unknown = Array.isArray(setting) ? setting[0] : setting;
    // A warning counts too: the check runs with --max-warnings 0.
    return level === undefined || level === 0 || level === 'off';
  });
}

it.each([['code', 'packages/core/src/index.ts'], ['tests', 'packages/core/src/index.test.ts']])('no agreed rule for %s has gone missing', async (kind, file) => {
  expect(agreed[kind]?.length).toBeGreaterThan(0);
  expect(await missing(file, agreed[kind] ?? [])).toStrictEqual([]);
});
