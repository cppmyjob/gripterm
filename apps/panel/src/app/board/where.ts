import type { Spot } from '@gripterm/core';

/** On the screen, as the mouse has it. */
export interface Point {
  readonly x: number;
  readonly y: number;
}
type Box = Pick<DOMRect, 'height' | 'left' | 'top' | 'width'>;

/** Where a card would go that is let go now. */
export interface Target {
  readonly at: Spot | null;
  /** The card it would stand before; null behind all of them. */
  readonly before: number | null;
  /** A line between the cards there; null where there is no other. */
  readonly gap: Box | null;
}

/** So thick is the line, and so far from the cards. */
const LINE = 3;
const BEFORE = { left: 6, top: 5 };
const BEHIND = 2;
/** Where two of them do not fit beside each other they stand below each other. */
const TWO = 1.9;

/** The cards of a cell stand from the left to the right, and then down. */
function gapIn(cell: Element, { x, y }: Point, carried: number): Pick<Target, 'before' | 'gap'> {
  const cards = [...cell.querySelectorAll<HTMLElement>('[data-card]')].filter((one) => Number(one.dataset.card) !== carried).map((one) => ({ number: Number(one.dataset.card), box: one.getBoundingClientRect() }));
  const last = cards.at(-1);
  if (last === undefined) return { before: null, gap: null };
  const isStack = cell.getBoundingClientRect().width < TWO * last.box.width;
  const next = cards.find(({ box: { left, top, width, height, bottom } }) => (isStack ? y < top + height / 2 : y < top || (y < bottom && x < left + width / 2)));
  const { left, top, right, bottom, width, height } = (next ?? last).box;
  const [across, along] = next === undefined ? [bottom + BEHIND, right + BEHIND] : [top - BEFORE.top, left - BEFORE.left];
  return { before: next?.number ?? null, gap: isStack ? { left, top: across, width, height: LINE } : { left: along, top, width: LINE, height } };
}

/** What lies there: a stage of a lane, or the lane of those that are in no workflow; null where no card can stand. */
export function targetAt(document: Document, point: Point, carried: number): Target | null {
  const lane = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-lane]');
  if (lane === null || lane === undefined) return null;
  const steps = [...lane.querySelectorAll<HTMLElement>('[data-stage]')];
  const step = steps.find((one) => point.y < one.getBoundingClientRect().bottom) ?? steps.at(-1);
  const cell = (step ?? lane).querySelector('[data-cell]');
  if (cell === null) return null;
  return { at: step === undefined ? null : { workflow: lane.dataset.lane ?? '', stage: step.dataset.stage ?? '' }, ...gapIn(cell, point, carried) };
}

const WAYS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** A card counts as one on that way only when it is so far. */
const ASIDE = 8;

/** The card one comes to with an arrow, the nearest one on that way. From nowhere it is the first of all. */
export function neighbour(cards: readonly HTMLElement[], from: HTMLElement | undefined, key: string): HTMLElement | undefined {
  if (from === undefined) return cards[0];
  const [[dx, dy], here] = [WAYS[key] ?? [0, 0], from.getBoundingClientRect()];
  const far = cards.map((card) => {
    const { left, top } = card.getBoundingClientRect();
    const [x, y] = [left - here.left, top - here.top];
    return { card, along: x * dx + y * dy, across: Math.abs(x * dy) + Math.abs(y * dx) };
  });
  return far.filter(({ along }) => along > ASIDE).toSorted((one, other) => one.along + 2 * one.across - other.along - 2 * other.across)[0]?.card;
}
