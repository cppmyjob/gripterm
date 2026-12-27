import ts from 'typescript';

const GROUPS = new Set(['describe', 'suite']);
const TESTS = new Set(['it', 'test']);

/** `it`, `it.each(...)`, `it.skipIf(...)` and so on: the word everything hangs on. */
function rootWord(node: ts.Expression): string {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node) || ts.isCallExpression(node)) return rootWord(node.expression);
  return '';
}

/** Every test of a file by its full name, with its text. Two texts that differ are two different tests. */
export function testCases(source: string): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  const file = ts.createSourceFile('t.ts', source, ts.ScriptTarget.Latest, true);
  const visit = (node: ts.Node, groups: readonly string[]): void => {
    if (ts.isCallExpression(node)) {
      const [title] = node.arguments;
      const word = rootWord(node.expression);
      if (title !== undefined && ts.isStringLiteralLike(title)) {
        if (GROUPS.has(word)) { ts.forEachChild(node, (child) => { visit(child, [...groups, title.text]); }); return; }
        if (TESTS.has(word)) { found.set([...groups, title.text].join(' > '), node.getText(file)); return; }
      }
    }
    ts.forEachChild(node, (child) => { visit(child, groups); });
  };
  visit(file, []);
  return found;
}

/** A name from the source against a name from a run: `%s` and `$field` stand for anything. */
export function sameName(written: string, ran: string): boolean {
  if (written === ran) return true;
  const pattern = written.replace(/[.*+?^{}()|[\]\\]/gu, '\\$&').replace(/%[a-z#%]|\$[\w.]+/giu, '.*');
  return new RegExp(`^${pattern}$`, 'su').test(ran);
}
