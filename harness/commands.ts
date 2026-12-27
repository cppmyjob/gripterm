import type { Memory } from './memory.ts';
import { PARTS, RULE_FILES, RULE_FOLDERS } from './map.ts';
import { type Answer, mayWrite } from './tdd.ts';

/** Everything that changes something at npm, under each name npm knows it by, and our own way to it. */
const NPM = /\b(?:npm|npx|pnpm|yarn)\b[^|;&\n]*\s["']?(?:pub?|publ\w*|unpu\w*|stage|deprecat\w*|dist-tags?|trust|owner|author|access|login|add-?user|token)\b|\bharness\/release\/run\b[^|;&\n]+\bpublish\b/u;

/** Ways around the checks, and what to do instead. */
const NEVER: readonly (readonly [RegExp, string])[] = [
  [/\bgit\b[^|;&\n]*\spush\b/u, 'Only the owner sends to GitHub, with "! git push".'],
  [/--no-verify\b|\bgit\b[^|;&\n]*\scommit\b[^|;&\n]*\s-[a-mo-z]*n[a-z]*\b/u, 'The commit check is never skipped. Fix what it says.'],
  [/hooksPath|\bcommit-tree\b|\bfast-import\b|\bfilter-(?:branch|repo)\b/u, 'This goes around the commit check.'],
  [/\bharness\/approve\b/u, 'Only the owner approves a change of the rules.'],
  [NPM, 'A version goes to npm from GitHub, after a push of the owner. What has to be done at npm by hand is done by the owner.'],
];

/** Work that cannot be brought back without a copy: the owner decides. */
const LOSES_WORK = /\bgit\b[^|;&\n]*\s(?:reset\s+--hard|clean\s+-|restore\b|checkout\s+(?:--\s|\.)|stash\s+(?:drop|clear)|branch\s+-D|rebase\b|update-ref\b|reflog\s+expire)/u;

const WRITES = /\btee\b|\bsed\b.*\s-i|\b(?:cp|mv|rm|touch|truncate|patch)\s|\bgit\s+(?:apply|mv|rm)\b|\b(?:node|python3?|perl|ruby)\b.*\s-(?:c|p?i?e)\b|<<|(?:Set|Add|Clear)-Content|Out-File|(?:New|Copy|Move|Remove)-Item|WriteAll/iu;
const REDIRECT = />{1,2}\s*["']?([^\s"'|;&]+)/gu;

const FOLDERS = [...new Set([...Object.values(PARTS).map((part) => `${part.folder}/`), ...RULE_FOLDERS])];
const GUARDED = new RegExp(`(?:${[...FOLDERS.map((folder) => `${RegExp.escape(folder)}[\\w./@-]*`), ...RULE_FILES.map((file) => RegExp.escape(file))].join('|')})`, 'gu');

/** Files of this repository a shell command writes to, as far as its text shows. The commit check sees the rest. */
export function writtenBy(command: string): readonly string[] {
  const steps = command.replaceAll('\\', '/').split(/&&|\|\||[;\n]/u);
  return steps.flatMap((step) => {
    const targets = [...step.matchAll(REDIRECT)].map(([, target]) => target ?? '').join(' ');
    return [...(WRITES.test(step) ? step : targets).matchAll(GUARDED)].map(([file]) => file);
  });
}

export function mayRun(command: string, memory: Memory, hashNow: (test: string) => string | null): Answer {
  const plain = command.replaceAll('\\', '/');
  const forbidden = NEVER.find(([pattern]) => pattern.test(plain));
  if (forbidden !== undefined) return { kind: 'stop', why: forbidden[1] };
  if (LOSES_WORK.test(plain)) return { kind: 'ask', why: 'This command can lose work that is not committed.' };
  return writtenBy(command).map((file) => mayWrite(file, memory, hashNow)).find((answer) => answer.kind !== 'go') ?? { kind: 'go' };
}
