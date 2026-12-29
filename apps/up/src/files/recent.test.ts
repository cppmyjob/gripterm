import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Seen } from '../git/look';
import { RecentFiles, type Repository } from './recent';
import type { NamedFile } from './trail';

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;
const DAY = 86_400_000;
let root = '';
const at = (way: string): string => path.join(root, way);
function put(way: string, agoMs: number, text = ''): string {
  mkdirSync(path.dirname(at(way)), { recursive: true });
  writeFileSync(at(way), text);
  const then = new Date(NOW - agoMs);
  utimesSync(at(way), then, then);
  return at(way);
}
beforeAll(() => { root = mkdtempSync(path.join(tmpdir(), 'gripterm-recent-')); });
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

const shop = (over: Partial<Seen>): Repository => ({ root: at('shop'), seen: { head: '1', changed: [], nested: [], mine: new Map(), counted: new Map(), history: null, ...over } });
const named = (keeper: string | null, ...paths: readonly string[]): readonly NamedFile[] => paths.map((file) => ({ path: file, keeper }));
const recent = async (one: Partial<Seen>, names: readonly NamedFile[] = []): Promise<readonly string[]> => (await new RecentFiles().of([shop(one)], names, NOW)).map(({ path: file, agoMs, committed }) => `${path.basename(file)} ${agoMs / MINUTE}${committed === true ? ' committed' : ''}`);

describe('the files somebody works on', () => {
  it('those that have changed, from the one that was written last, with what is known of them', async () => {
    const [first, second] = [put('shop/first.ts', 5 * MINUTE), put('shop/second.md', 9 * MINUTE, '- [x] a\n- [ ] b\n')];
    const counted = new Map([[first, { more: 3, fewer: 1, writtenAt: NOW - 5 * MINUTE }], [second, { more: 1, fewer: 0, writtenAt: NOW - 10 * MINUTE }]]);
    const changed = [{ path: at('shop/deleted.ts'), mark: 'gone', was: null }, { path: second, mark: 'added', was: null }, { path: first, mark: 'new', was: null }] as const;
    expect(await new RecentFiles().of([shop({ changed, counted })], named(at('shop'), first.toUpperCase(), at('shop/nowhere.ts'), root), NOW)).toStrictEqual([
      { path: first, agoMs: 5 * MINUTE, mark: 'new', lines: { more: 3, fewer: 1 }, boxes: null },
      // Its lines were counted before somebody has written into it again.
      { path: second, agoMs: 9 * MINUTE, mark: 'added', lines: null, boxes: { ticked: 1, all: 2 } },
    ]);
  });

  it('one in a repository is not there because an agent has named it: it may have read it, and what a pull brings was written a moment ago too', async () => {
    const [read, changed] = [put('shop/read.ts', MINUTE), put('shop/changed.ts', 2 * MINUTE)];
    expect(await recent({ changed: [{ path: changed, mark: 'changed', was: null }] }, named(at('Shop'), read, changed))).toStrictEqual(['changed.ts 2']);
  });

  it('neither is one of a repository that is not shown here: the person has taken it away, or there are too many', async () => {
    expect(await recent({}, named(at('api'), put('api/read.ts', MINUTE)))).toStrictEqual([]);
  });

  it('one of which no git can tell is there when an agent has named it, for a week: a plan, or a file in a repository git refuses to look at', async () => {
    const [plan, old, refused] = [put('papers/plan.md', 6 * DAY), put('papers/old.md', 8 * DAY), put('broken/a.ts', MINUTE)];
    const found = await new RecentFiles().of([shop({}), { root: at('broken'), seen: null }], [...named(null, plan, old), ...named(at('broken'), refused)], NOW);
    expect(found.map(({ path: file }) => path.basename(file))).toStrictEqual(['a.ts', 'plan.md']);
  });

  it('those of the last commits come after all others, at the time of the commit, and nobody is there twice', async () => {
    const [young, old, both] = [put('shop/young.ts', MINUTE), put('shop/old.ts', MINUTE), put('shop/both.ts', 30 * DAY)];
    const mine = new Map([[old, NOW - 20 * DAY], [both, NOW - 8 * MINUTE], [young, NOW - 7 * MINUTE], [at('shop/deleted.ts'), NOW]]);
    expect(await recent({ mine, changed: [{ path: both, mark: 'changed', was: null }] })).toStrictEqual(['both.ts 43200', 'young.ts 7 committed', 'old.ts 28800 committed']);
  });

  it('each of the two parts has an end', async () => {
    const many = Array.from({ length: 65 }, (_, number) => put(`shop/many/${number}.txt`, number * MINUTE));
    const changed = many.map((file) => ({ path: file, mark: 'new', was: null }) as const);
    const others = Array.from({ length: 65 }, (_, number) => put(`shop/others/${number}.md`, number * MINUTE));
    const both = await recent({ changed, mine: new Map(others.map((file, number) => [file, NOW - number * MINUTE])) });
    expect([both.length, both[59], both.at(-1)]).toStrictEqual([120, '59.txt 59', '59.md 59 committed']);
  });
});

it('the boxes of a document are counted again when somebody has written into it', async () => {
  const files = new RecentFiles();
  const boxes = async (): Promise<unknown> => (await files.of([], named(null, at('list.md')), NOW))[0]?.boxes;
  put('list.md', MINUTE, '- [ ] a\n');
  expect(await boxes()).toStrictEqual({ ticked: 0, all: 1 });
  writeFileSync(at('list.md'), '- [x] a\n');
  utimesSync(at('list.md'), new Date(NOW - MINUTE), new Date(NOW - MINUTE));
  expect(await boxes()).toStrictEqual({ ticked: 0, all: 1 });
  put('list.md', 0, '- [x] a\n');
  expect(await boxes()).toStrictEqual({ ticked: 1, all: 1 });
});
