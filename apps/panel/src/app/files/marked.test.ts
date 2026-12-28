import type { Mark } from '@gripterm/protocol';
import { expect, it } from 'vitest';
import { SHOP, at, folder } from '../testing/files';
import { keyOf, marksOf } from './marked';

const changed = (files: Readonly<Record<string, Mark>>): ReadonlyMap<string, Mark> => marksOf([folder({ changed: Object.entries(files).map(([way, mark]) => ({ path: at(way), mark })) })]);

it('a folder has the mark of the most important file in it, up to the project and not beyond', () => {
  const marks = changed({ 'src/cart/a.ts': 'new', 'src/cart/b.ts': 'changed', 'src/c.ts': 'clash', 'docs/plan.md': 'added' });
  expect([at('src/cart/a.ts'), at('src/cart'), at('src'), at('docs'), SHOP, 'C:\\work'].map((path) => marks.get(keyOf(path)))).toStrictEqual(['new', 'changed', 'clash', 'added', 'clash', undefined]);
});

it('what is gone is seen nowhere but in the list of git', () => {
  const marks = changed({ 'src/a.ts': 'gone' });
  expect([marks.get(keyOf(at('src/a.ts'))), marks.get(keyOf(at('src')))]).toStrictEqual(['gone', undefined]);
});
