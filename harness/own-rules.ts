import path from 'node:path';
import type { ESLint, Rule } from 'eslint';
import { FOLDER_OF_SYSTEMS, NAMES_OF_AGENTS, NAMES_OF_SYSTEMS, PARTS, type Part, partOf } from './map.ts';

const CYRILLIC = /[\u0400-\u04FF]/u;
const SCOPE = '@gripterm/';
const ROOT = path.resolve(import.meta.dirname, '..');
const DAY = 'YYYY-MM-DD';

function problem(text: string, create: Rule.RuleModule['create']): Rule.RuleModule {
  return { meta: { type: 'problem', schema: [], messages: { found: text } }, create };
}

/** Finds these words in names and in texts. Comments may say them. */
function without(words: RegExp, why: string): Rule.RuleModule {
  return problem(why, (context) => {
    const look = (node: Rule.Node, text: string): void => {
      if (words.test(text)) context.report({ node, messageId: 'found', data: { text } });
    };
    return {
      Identifier: (node): void => { look(node, node.name); },
      Literal: (node): void => { if (typeof node.value === 'string') look(node, node.value); },
      TemplateElement: (node): void => { look(node, node.value.raw); },
    };
  });
}

function isKnownLibrary(allowed: readonly string[], wanted: string): boolean {
  return allowed.some((library) => (library.endsWith('/*') ? wanted.startsWith(library.slice(0, -1)) : wanted === library || wanted.startsWith(`${library}/`)));
}

function whyNotOutside(name: string, part: Part, fromFile: string, wanted: string): string | null {
  const allowed = (wanted.startsWith('node:') && !part.pure) || (wanted === 'vitest' && fromFile.endsWith('.test.ts')) || isKnownLibrary(part.libraries, wanted);
  return allowed ? null : `${name} may not use ${wanted}`;
}

/** Why this import is not allowed here, or null when it is. */
export function whyNotImport(fromFile: string, wanted: string): string | null {
  const name = partOf(fromFile) ?? '';
  const part = PARTS[name];
  if (part === undefined) return `${fromFile} belongs to no part: draw it in harness/map.ts first`;
  if (wanted.startsWith('.')) return partOf(path.posix.join(path.posix.dirname(fromFile), wanted)) === name ? null : `${name} reaches into another part by path`;
  if (!wanted.startsWith(SCOPE)) return whyNotOutside(name, part, fromFile, wanted);
  if (wanted === `${SCOPE}testkit` && fromFile.endsWith('.test.ts')) return null;
  return part.mayUse.includes(wanted.slice(SCOPE.length)) ? null : `${name} may not use ${wanted.slice(SCOPE.length)}`;
}

/** What is wrong with a comment about unfinished work, or null. */
function whyNotWorkaround(comment: string, today: string): string | null {
  if (!/\b(?:TODO|FIXME|HACK|XXX|WORKAROUND)\b/u.test(comment)) return null;
  const until = /\bWORKAROUND\(until (\d{4}-\d{2}-\d{2})\): \S/u.exec(comment)?.[1];
  if (until === undefined) return `Unfinished work is written as WORKAROUND(until ${DAY}): why`;
  return until < today ? `This workaround ended on ${until}` : null;
}

export const ownRules: ESLint.Plugin = {
  rules: {
    /** Arrows between the parts are drawn in harness/map.ts and nowhere else. */
    map: problem('{{why}}', (context) => {
      const file = path.relative(ROOT, context.filename).split(path.sep).join('/');
      const look = (node: Rule.Node, source: unknown): void => {
        const wanted = (source as { value?: unknown } | null | undefined)?.value;
        const why = typeof wanted === 'string' ? whyNotImport(file, wanted) : 'the name of an import must be written out';
        if (why !== null) context.report({ node, messageId: 'found', data: { why } });
      };
      return {
        ImportDeclaration: (node): void => { look(node, node.source); },
        ExportAllDeclaration: (node): void => { look(node, node.source); },
        ExportNamedDeclaration: (node): void => { if (node.source) look(node, node.source); },
        ImportExpression: (node): void => { look(node, node.source); },
        TSImportType: (node: Rule.Node): void => { look(node, (node as unknown as { source: unknown }).source); },
      };
    }),

    /** The repository is public and read in English: comments, names and strings alike. */
    'english-only': problem('This line is not in English: {{text}}', (context) => ({
      Program(): void {
        context.sourceCode.lines.forEach((text, index) => {
          if (CYRILLIC.test(text)) context.report({ loc: { line: index + 1, column: 0 }, messageId: 'found', data: { text: text.trim() } });
        });
      },
    })),

    /** A shortcut taken on purpose says until when. After that day the check goes red by itself. */
    workaround: problem('{{why}}', (context) => ({
      Program(): void {
        for (const comment of context.sourceCode.getAllComments()) {
          const why = whyNotWorkaround(comment.value, new Date().toISOString().slice(0, DAY.length));
          if (why !== null && comment.loc) context.report({ loc: comment.loc, messageId: 'found', data: { why } });
        }
      },
    })),

    /** A common part that knows one agent by name stops being common. Comments may name anybody. */
    'no-agent-names': without(NAMES_OF_AGENTS, 'A common part must not know the word "{{text}}". It belongs in agents/.'),

    /** The next system is one more folder, and only as long as nobody else asks which one this is. */
    'one-system': without(NAMES_OF_SYSTEMS, `Nobody asks for "{{text}}" outside of ${FOLDER_OF_SYSTEMS}. Say there what is needed of a system.`),
  },
};
