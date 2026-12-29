const SECOND = 1000;
const BETWEEN = '\u0001';
/** What `git log` is asked to print before the files of each commit: its time and its author. With -z there is an empty sign after everything. */
export const LOG_FORMAT = '--format=%x01%ct%x00%an';

/** The files of somebody's commits by their way, each with the time of the last one it is in. Reads what `git log -z --name-only` prints in our format. */
export function filesBy(author: string, printed: string): ReadonlyMap<string, number> {
  const found = new Map<string, number>();
  for (const piece of printed.split(BETWEEN)) {
    const [time = '', name, ...ways] = piece.split('\0');
    if (name !== author) continue;
    // Before the first one there is the end of a line.
    for (const way of ways.map((written) => written.replace(/^\n/u, ''))) if (way !== '' && !found.has(way)) found.set(way, Number(time) * SECOND);
  }
  return found;
}

/** A commit as git tells it. */
export interface KnownCommit {
  readonly id: string;
  readonly at: number;
  readonly author: string;
  readonly title: string;
}

/** What `git log -z` is asked to print of each commit, and how many fields that are. */
export const COMMIT_FORMAT = '--format=%H%x00%ct%x00%an%x00%s';
const FIELDS = 4;

/** Reads what `git log -z` prints in that format. */
export function commitsIn(printed: string): readonly KnownCommit[] {
  const fields = printed.split('\0');
  return Array.from({ length: Math.floor(fields.length / FIELDS) }, (_, place) => {
    const [id = '', time, author = '', title = ''] = fields.slice(place * FIELDS);
    return { id, at: Number(time) * SECOND, author, title };
  });
}

/** Lines that have come and gone since the last commit. */
export interface Lines {
  readonly more: number;
  readonly fewer: number;
}

/** Two numbers and a way. After one that got another name both names follow as fields of their own. */
const RECORD = /(?<=^|\0)(\d+|-)\t(\d+|-)\t(?:([^\0]+)|\0[^\0]*\0([^\0]+))\0/gu;

/** Reads what `git diff --numstat -z` prints, by the way of the file. A picture has no lines. */
export function readLines(printed: string): ReadonlyMap<string, Lines> {
  const all = [...printed.matchAll(RECORD)].filter(([, more]) => more !== '-');
  return new Map(all.map(([, more, fewer, way, now]) => [way ?? now ?? '', { more: Number(more), fewer: Number(fewer) }]));
}
