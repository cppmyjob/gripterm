import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import { ownRules, whyNotImport } from './own-rules.ts';

function complaints(rule: string, source: string): number {
  const linter = new Linter({ configType: 'flat' });
  return linter.verify(source, [{ files: ['**/*.ts'], languageOptions: { parser: tseslint.parser }, plugins: { gripterm: ownRules }, rules: { [`gripterm/${rule}`]: 'error' } }], 'packages/core/src/a.ts').length;
}

describe('the map decides what may be imported', () => {
  it.each([
    ['packages/core/src/a.ts', './b', true],
    ['packages/core/src/a.ts', '../../protocol/src/b', false],
    ['packages/core/src/a.ts', 'node:fs', false],
    ['packages/core/src/a.ts', '@gripterm/protocol', false],
    ['packages/protocol/src/a.ts', '@gripterm/core', true],
    ['apps/relay/src/a.ts', '@gripterm/envelope', true],
    ['apps/relay/src/a.ts', '@gripterm/protocol', false],
    ['apps/relay/src/a.ts', '@gripterm/core', false],
    ['apps/up/src/a.ts', 'node:fs', true],
    ['apps/up/src/a.ts', 'node-pty', true],
    ['apps/panel/src/a.ts', 'node-pty', false],
    ['apps/panel/src/a.ts', '@angular/core', true],
    ['agents/codex/src/a.ts', '@gripterm/claude-code', false],
    ['packages/core/src/a.test.ts', '@gripterm/testkit', true],
    ['packages/core/src/a.ts', '@gripterm/testkit', false],
    ['apps/unknown/src/a.ts', './b', false],
  ])('%s takes %s: %s', (file, wanted, allowed) => {
    expect(whyNotImport(file, wanted) === null).toBe(allowed);
  });
});

describe('words', () => {
  it.each([
    ['no-agent-names', 'const claudeState = 1;', 1],
    ['no-agent-names', 'const kind = "codex";', 1],
    ['no-agent-names', '// Claude Code says it this way\nconst kind = 1;', 0],
    ['one-system', 'const ends = process.platform;', 1],
    ['one-system', 'const file = "C:/x/win32-x64/a.node";', 1],
    ['one-system', '// On win32 it is another way\nconst platforms = 1;', 0],
    ['english-only', '// \u043F\u0440\u0438\u0432\u0435\u0442', 1],
    ['workaround', '// TODO: later', 1],
    ['workaround', '// WORKAROUND: no date', 1],
    ['workaround', '// WORKAROUND(until 2020-01-01): long gone', 1],
    ['workaround', '// WORKAROUND(until 2999-01-01): the library loses the last line', 0],
  ])('%s: %s', (rule, source, count) => {
    expect(complaints(rule, source)).toBe(count);
  });
});
