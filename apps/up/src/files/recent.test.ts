import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Seen } from '../git/look';
import { RecentFiles } from './recent';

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

const seen = (over: Partial<Seen>): Seen => ({ head: '1', changed: [], nested: [], mine: new Map(), counted: new Map(), history: null, ...over });
const recent = async (one: Partial<Seen>, named: readonly string[] = []): Promise<readonly string[]> => (await new RecentFiles().of([seen(one)], named, NOW)).map(({ path: file, agoMs }) => `${path.basename(file)} ${agoMs / MINUTE}`);

describe('the files somebody works on', () => {
  it('those that have changed, from the one that was written last, with what is known of them', async () => {
    const [first, second] = [put('first.ts', 5 * MINUTE), put('second.md', 9 * MINUTE, '- [x] a\n- [ ] b\n')];
    const counted = new Map([[first, { more: 3, fewer: 1, writtenAt: NOW - 5 * MINUTE }], [second, { more: 1, fewer: 0, writtenAt: NOW - 10 * MINUTE }]]);
    const changed = [{ path: at('deleted.ts'), mark: 'gone', was: null }, { path: second, mark: 'added', was: null }, { path: first, mark: 'new', was: null }] as const;
    expect(await new RecentFiles().of([seen({ changed, counted })], [first.toUpperCase(), at('nowhere.ts'), root], NOW)).toStrictEqual([
      { path: first, agoMs: 5 * MINUTE, mark: 'new', lines: { more: 3, fewer: 1 }, boxes: null },
      // Its lines were counted before somebody has written into it again.
      { path: second, agoMs: 9 * MINUTE, mark: 'added', lines: null, boxes: { ticked: 1, all: 2 } },
    ]);
  });

  it('one that is known only from a commit stands at the time of the commit, and one that was named too at its own', async () => {
    const [committed, both] = [put('committed.ts', MINUTE), put('both.ts', 2 * MINUTE)];
    const mine = new Map([[committed, NOW - 7 * MINUTE], [both, NOW - 8 * MINUTE]]);
    expect(await recent({ mine }, [both])).toStrictEqual(['both.ts 2', 'committed.ts 7']);
  });

  it('one that was only named counts for a week', async () => {
    const [young, old] = [put('young.md', 6 * DAY), put('old.md', 8 * DAY)];
    expect(await recent({}, [young, old])).toStrictEqual(['young.md 8640']);
    expect(await recent({ mine: new Map([[old, 0]]) }, [old])).toStrictEqual(['old.md 11520']);
  });

  it('the list has an end', async () => {
    const many = Array.from({ length: 65 }, (_, number) => put(`many/${number}.txt`, number * MINUTE));
    const found = await recent({}, many);
    expect([found.length, found.at(-1)]).toStrictEqual([60, '59.txt 59']);
  });
});

it('the boxes of a document are counted again when somebody has written into it', async () => {
  const files = new RecentFiles();
  const boxes = async (): Promise<unknown> => (await files.of([], [at('list.md')], NOW))[0]?.boxes;
  put('list.md', MINUTE, '- [ ] a\n');
  expect(await boxes()).toStrictEqual({ ticked: 0, all: 1 });
  writeFileSync(at('list.md'), '- [x] a\n');
  utimesSync(at('list.md'), new Date(NOW - MINUTE), new Date(NOW - MINUTE));
  expect(await boxes()).toStrictEqual({ ticked: 0, all: 1 });
  put('list.md', 0, '- [x] a\n');
  expect(await boxes()).toStrictEqual({ ticked: 1, all: 1 });
});
