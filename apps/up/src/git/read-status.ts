import type { Mark } from '@gripterm/protocol';

/** A file by its way from the folder of the repository. */
interface ChangedWay {
  readonly way: string;
  readonly mark: Mark;
  /** Its way in the last commit, when it was another one. */
  readonly was: string | null;
}

interface Status {
  /** The number of the last commit; null when there is none yet. */
  readonly head: string | null;
  readonly changed: readonly ChangedWay[];
  /** Repositories of their own that lie in this one and that it does not know. */
  readonly nested: readonly string[];
}

/** How many words stand before the path, by the first sign of a record (`git status --porcelain=v2`). */
const BEFORE_THE_PATH: Readonly<Record<string, number>> = { 1: 8, 2: 9, u: 10, '?': 1 };
const LETTERS: Readonly<Record<string, Mark>> = { A: 'added', D: 'gone', R: 'moved', C: 'moved' };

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
    head: /^# branch\.oid ([\da-f]+)$/u.exec(records[0] ?? '')?.[1] ?? null,
    changed: files.filter((file) => !isFolder(file)),
    nested: files.filter(isFolder).map(({ way }) => way.slice(0, -1)),
  };
}
