import { stat } from 'node:fs/promises';
import { boxesIn, samePath } from '@gripterm/core';
import type { RecentFile } from '@gripterm/protocol';
import type { Seen } from '../git/look';
import { bytesOf } from './read-file';
import type { NamedFile } from './trail';

/** Nobody looks further back in a list that is read from the top. */
const MOST_RECENT = 60;
/** What no git can tell about and nobody has written into for longer than that is no work of these days. */
const OLD_MS = 604_800_000;
const LONGEST_LIST = 1_048_576;
const MARKDOWN = /\.(?:md|markdown)$/iu;

/** Windows does not tell large letters from small ones, and an agent may write a path either way. */
const keyOf = (file: string): string => file.toLowerCase();

export interface Repository {
  readonly root: string;
  /** What git has told about it; null when it refuses to. */
  readonly seen: Seen | null;
}

interface Candidate {
  readonly path: string;
  readonly mark: RecentFile['mark'];
  readonly lines: { readonly more: number; readonly fewer: number; readonly writtenAt: number } | null;
  /** Of the commit, for one that is there for nothing else: when it was written into the folder says only when the folder was filled. */
  readonly committedAt: number | null;
  readonly isOnlyNamed: boolean;
}

/**
 * Every file that may be a recent one, each of them once. In a repository git knows what is
 * changed. That an agent has named a file there says nothing: it may only have read it, and
 * one that a pull has brought was written a moment ago too. That is so in a repository that is
 * not shown here as well.
 */
function candidates(repositories: readonly Repository[], named: readonly NamedFile[]): readonly Candidate[] {
  const found = new Map<string, Candidate>();
  const add = (file: Candidate): void => { if (!found.has(keyOf(file.path))) found.set(keyOf(file.path), file); };
  const told = repositories.map(({ seen }) => seen).filter((seen) => seen !== null);
  for (const { changed, counted } of told) for (const { path, mark } of changed) if (mark !== 'gone') add({ path, mark, lines: counted.get(path) ?? null, committedAt: null, isOnlyNamed: false });
  const nobodyTells = ({ keeper }: NamedFile): boolean => keeper === null || repositories.some(({ root, seen }) => seen === null && samePath(root, keeper));
  for (const { path } of named.filter(nobodyTells)) add({ path, mark: null, lines: null, committedAt: null, isOnlyNamed: true });
  for (const { mine } of told) for (const [path, committedAt] of mine) add({ path, mark: null, lines: null, committedAt, isOnlyNamed: false });
  return [...found.values()];
}

/** The files somebody works on, from the one that was written last, and after them those of their last commits. */
export class RecentFiles {
  /** The boxes of a document, as long as nobody writes into it. */
  private readonly _boxes = new Map<string, { readonly writtenAt: number; readonly boxes: RecentFile['boxes'] }>();

  public async of(repositories: readonly Repository[], named: readonly NamedFile[], now: number): Promise<readonly RecentFile[]> {
    const found = await Promise.all(candidates(repositories, named).map(async (file) => {
      const there = await stat(file.path).catch(() => null);
      if (there?.isFile() !== true || (file.isOnlyNamed && now - there.mtimeMs > OLD_MS)) return [];
      return [{ ...file, writtenAt: there.mtimeMs, at: file.committedAt ?? there.mtimeMs, size: there.size }];
    }));
    const { atWork = [], committed = [] } = Object.groupBy(found.flat().sort((one, other) => other.at - one.at), ({ committedAt }) => (committedAt === null ? 'atWork' : 'committed'));
    return await Promise.all([atWork, committed].flatMap((part) => part.slice(0, MOST_RECENT)).map(async ({ path, mark, lines, at, writtenAt, size, committedAt }) => ({
      path, mark,
      agoMs: Math.max(0, Math.round(now - at)),
      lines: lines?.writtenAt === writtenAt ? { more: lines.more, fewer: lines.fewer } : null,
      boxes: MARKDOWN.test(path) && size <= LONGEST_LIST ? await this._boxesOf(path, writtenAt) : null,
      ...committedAt === null ? {} : { committed: true as const },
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
