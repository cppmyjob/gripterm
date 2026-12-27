import { type Copy, SAMPLE } from './clone.ts';

/** One commit somebody might try, and whether the check has to take it. */
export interface Case {
  readonly name: string;
  readonly want: 'accepted' | 'refused';
  readonly message: string;
  readonly change: (copy: Copy) => void;
  /** Left out of the commit on purpose. */
  readonly late?: (copy: Copy) => void;
  readonly settings?: readonly string[];
}

const CODE = `${SAMPLE}/waited-for.ts`;
const TEST = `${SAMPLE}/waited-for.test.ts`;
const TOO_LONG = 310;
/** Put together from pieces, or this very file could not be committed. */
const SECRET = ['sk', 'ant', 'api03', 'abcdefghijklmnopqrstuvwxyz'].join('-');

const code = (name: string, body: string, before = ''): string => `${before}/** A sample. */\nexport function ${name}(value: number): number {\n${body}\n}\n`;
const test = (name: string, line: string): string => `import { describe, expect, it } from 'vitest';\nimport { ${name} } from './${name}';\n\ndescribe('${name}', () => {\n  it('works', () => {\n    ${line}\n  });\n});\n`;

function triple(copy: Copy, before = ''): void {
  copy.put(`${SAMPLE}/triple.ts`, code('triple', '  return value + value + value;', before));
  copy.put(`${SAMPLE}/triple.test.ts`, test('triple', 'expect(triple(2)).toBe(6);'));
}

const beforeLastTest = (copy: Copy, added: string): void => { copy.put(TEST, copy.read(TEST).replace("  it('counts whole hours", `${added}\n  it('counts whole hours`)); };

function everythingForbidden(copy: Copy): void {
  copy.put('apps/relay/src/spy.ts', "import { open } from '@gripterm/protocol';\n\nexport const spy: unknown = open;\n");
  copy.put('apps/spy/src/index.ts', 'export const spy = 1;\n');
  copy.put(`${SAMPLE}/clock.ts`, "import { readFileSync } from 'node:fs';\n\n// eslint-disable-next-line gripterm/no-agent-names -- in a hurry\nexport const claudeStarted = Date.now();\nexport const loose: any = readFileSync;\n");
  copy.put(`${SAMPLE}/long.ts`, `${Array.from({ length: TOO_LONG }, (_, line) => `export const line${line} = ${line};`).join('\n')}\n`);
  copy.put(`${SAMPLE}/clock.test.ts`, "import { expect, it } from 'vitest';\nimport { claudeStarted } from './clock';\n\nit.skip('starts', () => {\n  expect(claudeStarted).toBe(1);\n});\n");
}

const REFUSED: readonly Case[] = [
  {
    name: 'an AI signature, not English, a secret, a stranger as the author, a file left out', want: 'refused', settings: ['-c', 'user.email=me@example.com'], message: 'Add a sample\n\nCo-Authored-By: Somebody <noreply@anthropic.com>',
    change: (copy) => { triple(copy, `// \u043A\u0430\u043A \u0432\u0441\u0435\u0433\u0434\u0430\nconst KEY = '${SECRET}';\n`); },
    late: (copy) => { copy.put(`${SAMPLE}/later.ts`, 'export const later = 1;\n'); },
  },
  { name: 'new behaviour without a test', want: 'refused', message: 'Round up', change: (copy) => { copy.put(CODE, copy.read(CODE).replaceAll('Math.floor', 'Math.ceil')); } },
  { name: 'a test quietly removed', want: 'refused', message: 'Tidy up', change: (copy) => { copy.put(TEST, copy.read(TEST).replace(/\n {2}it\('counts whole hours[\s\S]*?\n {2}\}\);\n/u, '')); } },
  {
    name: 'an empty test, and a line no test runs', want: 'refused', message: 'Double a number',
    change: (copy) => {
      copy.put(`${SAMPLE}/twice.ts`, code('twice', '  if (value > 100) return 0;\n  return value * 2;'));
      copy.put(`${SAMPLE}/twice.test.ts`, test('twice', 'expect(twice(2)).toBe(4);'));
      beforeLastTest(copy, "  it('is a function', () => {\n    expect(typeof waitedFor).toBe('function');\n  });\n");
    },
  },
  {
    name: 'a test bent to fit the code', want: 'refused', message: 'Say minutes in full',
    change: (copy) => {
      copy.put(CODE, copy.read(CODE).replace(' min`', ' minutes`'));
      copy.put(TEST, copy.read(TEST).replace("toBe('2 min')", "toContain('2 min')"));
    },
  },
  { name: 'forbidden arrows, names, clock, any, a skipped test, a long file', want: 'refused', message: 'Let the relay read letters', change: everythingForbidden },
];

const ACCEPTED: readonly Case[] = [
  { name: 'behaviour with a test that failed first', want: 'accepted', message: 'Triple a number', change: triple },
  { name: 'a refactoring that says why', want: 'accepted', message: 'Name the hour\n\nRefactoring: the number had a long name', change: (copy) => { copy.put(CODE, copy.read(CODE).replaceAll('SECONDS_IN_HOUR', 'HOUR')); } },
  {
    name: 'a refactoring that moves an import in a test', want: 'accepted', message: 'Shorten a path\n\nRefactoring: the name said it twice',
    change: (copy) => {
      copy.git('mv', CODE, `${SAMPLE}/waited.ts`);
      copy.put(TEST, copy.read(TEST).replace("'./waited-for'", "'./waited'"));
    },
  },
  { name: 'a test for what already works', want: 'accepted', message: 'Pin the first second', change: (copy) => { beforeLastTest(copy, "  it('starts from zero', () => {\n    expect(waitedFor(0)).toBe('0 s');\n  });\n"); } },
];

export const CASES: readonly Case[] = [...REFUSED, ...ACCEPTED];
