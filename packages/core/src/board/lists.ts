/** One line of a text, and which one it is. */
export interface Line {
  readonly at: number;
  readonly text: string;
}

/** A line of a list, as far as that line alone tells. */
interface Row extends Line {
  /** Null when there is none before it. */
  readonly number: number | null;
  /** So many signs further in than the edge. */
  readonly indent: number;
  /** So many headings stand before it. */
  readonly section: number;
}
/** A point of a list, and the one it is a part of. */
export interface Point extends Row {
  readonly above: Point | null;
}

/** Whatever stands so much further in than another one is a part of that. */
const DEEPER = 2;
const TAB = '    ';
/** Agents set one of these before what they say, and every row behind the first one stands as far in as their words. */
const SPEAKS = /^[\u25CF\u23FA\u2022]\s/u;
const POINT = /^ *(?:(\d+)[.)]\s+|[-*+]\s+(?:\[[ x]\]\s+)?)(\S.*)$/iu;

const evenly = (line: string): string => line.replace(SPEAKS, '  ').replace(/^\s+/u, (space) => space.replaceAll('\t', TAB).replaceAll(/[^ ]/gu, ' '));
const indentOf = (line: string): number => line.length - line.trimStart().length;

/** The rows of all lists in a text, and where else a paragraph begins. */
function rowsIn(given: readonly string[]): { readonly rows: readonly Row[]; readonly paragraphs: readonly Pick<Row, 'at' | 'indent'>[] } {
  const [rows, paragraphs]: [Row[], Pick<Row, 'at' | 'indent'>[]] = [[], []];
  let section = 0;
  for (const [at, line] of given.map(evenly).entries()) {
    const [, number, text] = POINT.exec(line) ?? [];
    if (/^#{1,6}\s+\S/u.test(line)) section += 1;
    else if (text !== undefined) rows.push({ at, text, number: number === undefined ? null : Number(number), indent: indentOf(line), section });
    else if (line.trim() !== '' && (given[at - 1] ?? '').trim() === '') paragraphs.push({ at, indent: indentOf(line) });
  }
  return { rows, paragraphs };
}

/** For each of them how far out one comes behind it, before the next heading. */
function laterOut(rows: readonly Row[]): readonly number[] {
  const outs: number[] = [];
  for (const [at, { section }] of [...rows.entries()].toReversed()) {
    const next = rows[at + 1];
    outs[at] = next?.section === section ? Math.min(next.indent, outs[at + 1] ?? Infinity) : Infinity;
  }
  return outs;
}

/** When one stands further out than all others, they belong to it, or its row was copied without what stood before it. So the next ones stand beside it. */
function withNextOnes(points: readonly Point[]): readonly Point[] {
  const [only, ...more] = points.filter(({ above }) => above === null);
  if (only === undefined || more.length > 0) return points;
  const edge = points.reduce((least, one) => (one === only ? least : Math.min(least, one.indent)), Infinity) + DEEPER;
  const all = new Map<Point, Point>();
  for (const one of points) all.set(one, { ...one, above: one.indent < edge || one.above === null ? null : all.get(one.above) ?? null });
  return [...all.values()];
}

/** One that may still have parts, and whether a paragraph has begun behind it as far out as it stands. */
interface Open {
  readonly point: Point;
  readonly isEnded: boolean;
}
/** Whose part a row is: of the nearest one that stands further out. A paragraph ends that, unless its list goes on behind the row. */
function ownerOf(open: readonly Open[], row: Row, out = Infinity): Point | null {
  const last = open.at(-1);
  return last !== undefined && (!last.isEnded || out <= row.indent - DEEPER) ? last.point : null;
}

/** The points of all lists in a text. */
export function pointsIn(lines: readonly string[]): readonly Point[] {
  const { rows, paragraphs } = rowsIn(lines);
  const outs = laterOut(rows);
  const points: Point[] = [];
  let open: readonly Open[] = [];
  let next = 0;
  for (const [at, row] of rows.entries()) {
    for (let found = paragraphs[next]; found !== undefined && found.at < row.at; found = paragraphs[next]) {
      const { indent } = found;
      open = open.map((one) => (indent < one.point.indent + DEEPER ? { ...one, isEnded: true } : one));
      next += 1;
    }
    open = open.filter(({ point }) => point.section === row.section && point.indent <= row.indent - DEEPER);
    const point = { ...row, above: ownerOf(open, row, outs[at]) };
    points.push(point);
    open = [...open, { point, isEnded: false }];
  }
  return withNextOnes(points);
}

/** The one it belongs to, and that belongs to no other. It may be the point itself. */
export function topOf(point: Point): Point {
  let top = point;
  while (top.above !== null) top = top.above;
  return top;
}

const numberIn = ({ number }: Point): number => number ?? 0;
/** A list begins with 0 or 1, and another one behind a greater number, behind a heading, or further in. Any other number that goes back there is of no list, and one that goes back in the middle of a list says that it has no order. */
function counts(one: Point, last: Point | undefined): 'another' | 'back' | 'on' {
  if (last === undefined) return 'another';
  const isBack = numberIn(one) < numberIn(last);
  const isElsewhere = one.section !== last.section || one.indent >= last.indent + DEEPER;
  if (numberIn(one) <= 1 ? isBack || isElsewhere : isBack && isElsewhere) return 'another';
  return isBack ? 'back' : 'on';
}

/** The first list of at least two with numbers in order. One number may be missing, or be there twice. */
export function numberedList(points: readonly Point[]): readonly Point[] {
  const lists: { readonly all: Point[]; isInOrder: boolean }[] = [];
  for (const one of points.filter(({ number }) => number !== null)) {
    const list = lists.at(-1);
    const how = counts(one, list?.all.at(-1));
    if (list === undefined || how === 'another') lists.push({ all: [one], isInOrder: numberIn(one) <= 1 });
    else {
      list.all.push(one);
      list.isInOrder &&= how === 'on';
    }
  }
  return lists.find(({ all, isInOrder }) => isInOrder && all.length > 1)?.all ?? [];
}
