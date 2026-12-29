import { signal } from '@angular/core';
import { expect, it } from 'vitest';
import { Fronts } from './fronts';
import { newSheet } from './sheet';

const terminal = signal('one');
const file = (path: string, over: Partial<Parameters<Fronts['bring']>[0]> = {}): Parameters<Fronts['bring']>[0] => ({ path, past: null, goal: null, mode: null, ...over });
const fronts = (...paths: readonly string[]): Fronts => {
  const made = new Fronts(terminal);
  for (const path of paths) made.bring(file(path));
  return made;
};
const seen = (of: Fronts): unknown => [of.now()?.path, of.now()?.before?.path ?? null];

it('one step back is remembered, and from there it leads to where the person was', () => {
  const all = fronts('a', 'b', 'c');
  expect(seen(all)).toStrictEqual(['c', 'b']);
  all.back();
  expect(seen(all)).toStrictEqual(['b', 'c']);
  all.back();
  expect(seen(all)).toStrictEqual(['c', 'b']);
});

it('nothing leads back from the first one, from one that is opened again, and from one that is opened after the last one was closed', () => {
  const first = fronts('a');
  first.back();
  const again = fronts('a', 'b', 'b');
  const closed = fronts('a', 'b');
  closed.shut();
  closed.bring(file('c'));
  expect([first, again, closed].map(seen)).toStrictEqual([['a', null], ['b', 'a'], ['c', null]]);
  closed.shut();
  closed.back();
  expect(closed.now()).toBeNull();
});

it('comes back as it was left, in the width the files have now, and each terminal has its own', () => {
  const all = fronts('plan.md');
  all.change({ mode: 'read' });
  all.bring(file('a', { goal: { line: 3 } }));
  all.change({ wide: true });
  terminal.set('two');
  all.bring(file('other'));
  all.back();
  expect(seen(all)).toStrictEqual(['other', null]);
  terminal.set('one');
  all.back();
  expect(all.now()).toMatchObject({ path: 'plan.md', mode: 'read', wide: true, before: { path: 'a', goal: { line: 3 } } });
});

it('may be a file as a commit has left it, and what that was may be known only later. One that has another name now is found by that', () => {
  const past = { words: 'One', sheet: newSheet('a') };
  const all = fronts();
  all.bring(file('a', { past }));
  all.bring(file('a'));
  const known = { ...past.sheet, before: 'old' };
  all.fill(past, known);
  all.bring(file('b'));
  all.rename((path) => `new/${path}`);
  expect(seen(all)).toStrictEqual(['new/b', 'new/a']);
  const other = fronts('b');
  other.bring(file('a', { past }));
  other.bring(file('c'));
  other.fill(past, known);
  other.rename((path) => `new/${path}`);
  other.back();
  expect([other.now()?.path, other.now()?.past?.sheet]).toStrictEqual(['a', known]);
});
