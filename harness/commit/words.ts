import { existsSync, readFileSync } from 'node:fs';
import { AUTHOR } from '../map.ts';
import { recall } from '../memory.ts';
import { changedRules } from '../rules.ts';
import { type Change, before, git, now } from './change.ts';
import { newCases } from './new-cases.ts';
import { testCases } from './test-cases.ts';

const CYRILLIC = /[\u0400-\u04FF]/u;
const SIGNED_BY_AI = /co-authored-by|claude-session|claude\.ai\/|generated (?:with|by)|noreply@anthropic|\u{1F916}/iu;
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-ant-[\w-]{20,}|\bgh[pousr]_\w{30,}|\bnpm_\w{30,}|\bAKIA[0-9A-Z]{16}\b/u;
const TEXT_FILE = /\.(?:ts|mjs|js|json|md|html|css|scss|yaml|yml|sh)$|Dockerfile$|\.githooks\//u;

function author(): readonly string[] {
  return ['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT'].filter((who) => !git('var', who).startsWith(`${AUTHOR} `)).map((who) => `${who} is not "${AUTHOR}": this repository is public`);
}

function privateList(): string | null {
  try {
    return git('config', 'gripterm.privateWords').trim();
  } catch {
    return null;
  }
}

/** Words of the owner's work, kept outside the repository because the list itself is private. */
function privateWords(): RegExp | null {
  const list = privateList();
  if (list === null) return null;
  if (!existsSync(list)) throw new Error(`The list of private words is gone: ${list}`);
  return new RegExp(readFileSync(list, 'utf8').split(/\r?\n/u).filter((line) => line !== '').join('|'), 'iu');
}

export function aboutMessage(message: string, change: Change): readonly string[] {
  const complaints: string[] = [];
  if (SIGNED_BY_AI.test(message)) complaints.push('The message carries an AI signature');
  if (CYRILLIC.test(message)) complaints.push('The message is not in English');
  if (change.product.length > 0 && newCases(change).length === 0 && !/^Refactoring: \S/mu.test(message)) {
    complaints.push('The code changed and no test is new. New behaviour needs a test; reshaping needs a line "Refactoring: why"');
  }
  const lost = change.tests.concat(change.gone.filter((file) => file.endsWith('.test.ts'))).flatMap((file) => {
    const left = testCases(now(file));
    return [...testCases(before(file) ?? '').keys()].filter((name) => !left.has(name));
  });
  if (lost.length > 0 && !/^Tests removed: \S/mu.test(message)) complaints.push(`Tests disappear without a line "Tests removed: why": ${lost.join('; ')}`);
  return complaints;
}

export function aboutFiles(change: Change): readonly string[] {
  const words = privateWords();
  return [
    ...author(),
    ...change.leftOut.map((file) => `${file} is changed but not staged: the checks would look at something else`),
    ...changedRules(recall()).map((file) => `${file} is a rule and the owner has not approved this text of it`),
    ...change.present.filter((file) => TEXT_FILE.test(file)).flatMap((file) => {
      const text = now(file);
      return [
        CYRILLIC.test(text) ? `${file} is not in English` : '',
        words?.test(text) === true ? `${file} holds a private word: ${words.exec(text)?.[0] ?? ''}` : '',
        SECRET.test(text) ? `${file} holds something that looks like a secret` : '',
      ].filter((line) => line !== '');
    }),
  ];
}
