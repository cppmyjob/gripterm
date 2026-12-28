import { stat } from 'node:fs/promises';
import { boxesIn } from '@gripterm/core';
import type { RecentFile } from '@gripterm/protocol';
import type { Seen } from '../git/look';
import { bytesOf } from './read-file';

/** Nobody looks further back in a list that is read from the top. */
const MOST_RECENT = 60;
/** One that was only named and that nobody has written into for longer than that is no work of these days. */
const OLD_MS = 604_800_000;
const LONGEST_LIST = 1_048_576;
const MARKDOWN = /\.(?:md|markdown)$/iu;

/** Windows does not tell large letters from small ones, and an agent may write a path either way. */
const keyOf = (file: string): string => file.toLowerCase();

interface Candidate {
  readonly path: string;
  readonly mark: RecentFile['mark'];
  readonly lines: { readonly more: number; readonly fewer: number; readonly writtenAt: number } | null;
  /** Of the commit, for one that is known from nothing else: when it was written into the folder says only when the folder was filled. */
  readonly committedAt: number | null;
  readonly isOnlyNamed: boolean;
}

/** Every file that may be a recent one, each of them once. What git says of it counts more than that somebody has named it. */
function candidates(seen: readonly Seen[], named: readonly string[]): readonly Candidate[] {
  const found = new Map<string, Candidate>();
  const add = (file: Candidate): void => { if (!found.has(keyOf(file.path))) found.set(keyOf(file.path), file); };
  for (const { changed, counted } of seen) for (const { path, mark } of changed) if (mark !== 'gone') add({ path, mark, lines: counted.get(path) ?? null, committedAt: null, isOnlyNamed: false });
  const mine = new Map(seen.flatMap(({ mine: files }) => [...files]).map(([path, at]) => [keyOf(path), { path, at }]));
  // A file that is in a commit and was named too stands where it was written.
  for (const path of named) add({ path, mark: null, lines: null, committedAt: null, isOnlyNamed: !mine.has(keyOf(path)) });
  for (const { path, at } of mine.values()) add({ path, mark: null, lines: null, committedAt: at, isOnlyNamed: false });
  return [...found.values()];
}

/** The files somebody works on, from the one that was written last. */
export class RecentFiles {
  /** The boxes of a document, as long as nobody writes into it. */
  private readonly _boxes = new Map<string, { readonly writtenAt: number; readonly boxes: RecentFile['boxes'] }>();

  public async of(seen: readonly Seen[], named: readonly string[], now: number): Promise<readonly RecentFile[]> {
    const found = await Promise.all(candidates(seen, named).map(async (file) => {
      const there = await stat(file.path).catch(() => null);
      if (there?.isFile() !== true || (file.isOnlyNamed && now - there.mtimeMs > OLD_MS)) return [];
      return [{ ...file, writtenAt: there.mtimeMs, at: file.committedAt ?? there.mtimeMs, size: there.size }];
    }));
    const newest = found.flat().sort((one, other) => other.at - one.at).slice(0, MOST_RECENT);
    return await Promise.all(newest.map(async ({ path, mark, lines, at, writtenAt, size }) => ({
      path, mark,
      agoMs: Math.max(0, Math.round(now - at)),
      lines: lines?.writtenAt === writtenAt ? { more: lines.more, fewer: lines.fewer } : null,
      boxes: MARKDOWN.test(path) && size <= LONGEST_LIST ? await this._boxesOf(path, writtenAt) : null,
    })));
  }

  private async _boxesOf(file: string, writtenAt: number): Promise<RecentFile['boxes']> {
    const known = this._boxes.get(file);
    if (known?.writtenAt === writtenAt) return known.boxes;
    const bytes = await bytesOf(file);
    const boxes = 'refused' in bytes ? null : boxesIn(bytes.toString());
    this._boxes.set(file, { writtenAt, boxes });
    return boxes;
  }
}
