import type { Mark } from '@gripterm/protocol';

/** A file by its way from the folder of the repository. */
interface ChangedWay {
  readonly way: string;
  readonly mark: Mark;
  /** Its way in the last commit, when it was another one. */
  readonly was: string | null;
}

interface Status {
  /** Null when there is none in the folder, as in the middle of a rebase. */
  readonly branch: string | null;
  /** The number of the last commit; null when there is none yet. */
  readonly head: string | null;
  readonly changed: readonly ChangedWay[];
  /** Repositories of their own that lie in this one and that it does not know. */
  readonly nested: readonly string[];
}

/** How many words stand before the path, by the first sign of a record (`git status --porcelain=v2`). */
const BEFORE_THE_PATH: Readonly<Record<string, number>> = { 1: 8, 2: 9, u: 10, '?': 1 };
const LETTERS: Readonly<Record<string, Mark>> = { A: 'added', D: 'gone', R: 'moved', C: 'moved' };
/** Git writes it in the place of a branch. */
const NONE = '(detached)';

/** The first letter is for what will be committed, the second for what lies in the folder. That one counts when there is one, as in an editor. */
function markOf(kind: string, [ready = '.', lying = '.']: string): Mark {
  if (kind === '?') return 'new';
  return kind === 'u' ? 'clash' : LETTERS[lying === '.' ? ready : lying] ?? 'changed';
}

function fileIn(record: string, next: string | undefined): ChangedWay | null {
  const words = record.split(' ');
  const [kind = '', state = ''] = words;
  const before = BEFORE_THE_PATH[kind];
  if (before === undefined) return null;
  return { way: words.slice(before).join(' '), mark: markOf(kind, state), was: kind === '2' ? next ?? null : null };
}

/** What the first records say about the branch, each after a word of its own. */
function headIn([first = '', second = '']: readonly string[]): Pick<Status, 'branch' | 'head'> {
  const branch = /^# branch\.head (.+)$/u.exec(second)?.[1];
  return { head: /^# branch\.oid ([\da-f]+)$/u.exec(first)?.[1] ?? null, branch: branch === undefined || branch === NONE ? null : branch };
}

/** Reads what `git status --porcelain=v2 --branch -z` prints. */
export function readStatus(printed: string): Status {
  const records = printed.split('\0');
  const files: ChangedWay[] = [];
  for (let at = 0; at < records.length; at += 1) {
    const file = fileIn(records[at] ?? '', records[at + 1]);
    if (file === null) continue;
    files.push(file);
    // The way it had before is a record of its own.
    if (file.was !== null) at += 1;
  }
  const isFolder = ({ way }: ChangedWay): boolean => way.endsWith('/');
  return {
    ...headIn(records),
    changed: files.filter((file) => !isFolder(file)),
    nested: files.filter(isFolder).map(({ way }) => way.slice(0, -1)),
  };
}

/** Reads what `git diff-tree -z --name-status` prints: a letter and a way, and for a file that was moved the old one before the new one. */
export function readNameStatus(printed: string): readonly ChangedWay[] {
  const fields = printed.split('\0');
  const files: ChangedWay[] = [];
  for (let at = 0; at + 1 < fields.length; at += 2) {
    const mark = LETTERS[fields[at]?.[0] ?? ''] ?? 'changed';
    const was = mark === 'moved' ? fields[at + 1] ?? null : null;
    if (was !== null) at += 1;
    files.push({ way: fields[at + 1] ?? '', mark, was });
  }
  return files;
}
