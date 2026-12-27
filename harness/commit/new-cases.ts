import { partOf } from '../map.ts';
import { type Change, before, now } from './change.ts';
import { testCases } from './test-cases.ts';

/** Tests of the parts that this commit adds or rewrites. A test whose text is the same is the same test, wherever it moved inside its file. */
export function newCases(change: Change): readonly { readonly file: string; readonly name: string }[] {
  return change.tests.filter((file) => partOf(file) !== null).flatMap((file) => {
    const old = testCases(before(file) ?? '');
    return [...testCases(now(file))].filter(([name, text]) => old.get(name) !== text).map(([name]) => ({ file, name }));
  });
}
