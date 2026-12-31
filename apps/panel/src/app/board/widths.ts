import { OTHER, OTHER_NAME } from './columns';

/** One column of a lane: the stages, the turn of the person, and that of each who takes part. */
export interface Column {
  readonly kind: 'each' | 'own' | 'stages';
  /** Under this name the file has its width. */
  readonly name: string;
}

/** Until somebody has pulled an edge. The own column has whatever the others leave. */
const USUAL: Readonly<Record<Column['kind'], number>> = { stages: 210, own: 236, each: 160 };
/** Narrower than that nobody can read a card. */
const LEAST = 104;
/** For the lines on the left, from a stage back to an earlier one. */
const GUTTER = 14;
/** Of a lane beside its columns, on both sides together. */
const PADDING = 22;

/** `others` are those who have a column beside that of the person. */
export const columnsOf = (others: readonly string[]): readonly Column[] => [{ kind: 'stages', name: 'stages' }, { kind: 'own', name: 'own' }, ...others.map((who) => ({ kind: 'each', name: who === OTHER ? OTHER_NAME : who } as const))];

const leastOf = ({ kind }: Column): number => (kind === 'own' ? USUAL.own : LEAST);

/** As a grid takes it. Where there is no room for all of them they give way down to the least. */
export function tracksOf(columns: readonly Column[], widths: Readonly<Record<string, number>>): string {
  return columns.map((column) => `minmax(${leastOf(column)}px, ${column.kind === 'own' ? '1fr' : `${Math.max(LEAST, widths[column.name] ?? USUAL[column.kind])}px`})`).join(' ');
}

/** A lane that has less room than this shows the cards of the others below the own ones. */
export const leastWidth = (columns: readonly Column[]): number => PADDING + GUTTER + columns.reduce((sum, column) => sum + leastOf(column), 0);

/** The edge before the column at this place goes so far: one is wider, its neighbour narrower by as much, and neither narrower than somebody can read. `was` is how wide all of them are now. */
export function pulled(columns: readonly Column[], place: number, by: number, was: readonly number[]): Readonly<Record<string, number>> {
  const [left, right] = [columns[place - 1], columns[place]];
  if (left === undefined || right === undefined) return {};
  const [before, after] = [was[place - 1] ?? 0, was[place] ?? 0];
  const far = Math.max(leastOf(left) - before, Math.min(by, after - leastOf(right)));
  return Object.fromEntries([[left, before + far], [right, after - far]].flatMap(([column, width]) => ((column as Column).kind === 'own' ? [] : [[(column as Column).name, Math.round(width as number)]])));
}

/** Both columns at that edge are as wide as usual. */
export const usualAt = (columns: readonly Column[], place: number): Readonly<Record<string, null>> => Object.fromEntries(columns.slice(place - 1, place + 1).filter(({ kind }) => kind !== 'own').map(({ name }) => [name, null]));
