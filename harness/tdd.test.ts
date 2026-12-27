import { describe, expect, it } from 'vitest';
import { mayRun, writtenBy } from './commands.ts';
import type { Memory } from './memory.ts';
import { mayWrite } from './tdd.ts';

const CODE = 'packages/core/src/terminal/name.ts';
const TEST = 'packages/core/src/terminal/name.test.ts';
const green: Memory = { runs: { [TEST]: { red: [], green: 3, hash: 'same' } }, refactoring: null, approved: {} };
const red: Memory = { ...green, runs: { [TEST]: { red: ['a name > is cut'], green: 2, hash: 'same' } } };
const same = (): string => 'same';

describe('code is locked until a test is red', () => {
  it.each([
    ['all tests are green', CODE, green, same, 'stop'],
    ['a test of the same part is red', CODE, red, same, 'go'],
    ['a test of another part is red', 'apps/relay/src/index.ts', red, same, 'stop'],
    ['the red test has changed since it ran', CODE, red, (): string => 'other', 'stop'],
    ['a refactoring is open', CODE, { ...green, refactoring: 'a better name' }, same, 'go'],
    ['a test is what is being written', TEST, green, same, 'go'],
    ['a rule is what is being written', 'eslint.config.mjs', red, same, 'ask'],
  ])('when %s', (_when, file, memory, hashNow, answer) => {
    expect(mayWrite(file, memory, hashNow).kind).toBe(answer);
  });
});

describe('a shell command is judged by what it writes', () => {
  it.each([
    [`cat > ${CODE} <<'EOT'`, [CODE]],
    [`sed -i 's/a/b/' ${CODE}`, [CODE]],
    [`grep name ${CODE} > notes.txt`, []],
    [`Set-Content packages\\core\\src\\terminal\\name.ts 'x'`, [CODE]],
    [`npx vitest run ${TEST} 2>&1`, []],
    ['echo x >> CLAUDE.md', ['CLAUDE.md']],
  ])('%s', (command, files) => {
    expect(writtenBy(command)).toStrictEqual(files);
  });

  it.each(['git push', 'git -C . push origin main', 'git commit -nm x', 'git commit --no-verify', 'git -c core.hooksPath=x commit', 'node harness/approve.ts'])('never: %s', (command) => {
    expect(mayRun(command, green, same).kind).toBe('stop');
  });

  it.each(['git reset --hard', 'git clean -fd', 'git restore .', 'git stash drop'])('asks the owner: %s', (command) => {
    expect(mayRun(command, green, same).kind).toBe('ask');
  });

  it.each(['git status', 'git commit -m "Say why"', 'git log --oneline -n 5', 'pnpm check'])('goes: %s', (command) => {
    expect(mayRun(command, green, same).kind).toBe('go');
  });
});
