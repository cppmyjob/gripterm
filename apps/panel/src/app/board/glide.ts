import { DOCUMENT, afterRenderEffect, effect, inject } from '@angular/core';

const LASTS_MS = 320;
/** What has moved less than this has not moved. */
const HOLDS = 2;

interface Place {
  readonly left: number;
  readonly top: number;
  readonly lane: string | undefined;
  /** From the top of its lane: a lane above may have grown meanwhile. */
  readonly inLane: number;
}

/** Cards that stand somewhere else now go there before the eyes of the person. `moves` is read for what they stand by. Said while the board is being made. */
export function glides(board: HTMLElement, moves: () => unknown): void {
  const window = inject(DOCUMENT).defaultView;
  const places = (): ReadonlyMap<string, Place> => new Map([...board.querySelectorAll<HTMLElement>('[data-lane] [data-card]')].map((card) => {
    const [{ left, top }, lane] = [card.getBoundingClientRect(), card.closest<HTMLElement>('[data-lane]')];
    return [card.dataset.card ?? '', { left, top, lane: lane?.dataset.lane, inLane: top - (lane?.getBoundingClientRect().top ?? 0) }];
  }));
  let before: ReturnType<typeof places> = new Map();
  // It comes before anything is drawn anew, and the other one after that.
  effect(() => { moves(); before = places(); });
  afterRenderEffect(() => {
    moves();
    if (window?.matchMedia('(prefers-reduced-motion: reduce)').matches !== false) return;
    for (const [number, is] of places()) {
      const was = before.get(number);
      if (was === undefined) continue;
      const [x, y] = [was.left - is.left, was.lane === is.lane ? was.inLane - is.inLane : was.top - is.top];
      if (Math.abs(x) < HOLDS && Math.abs(y) < HOLDS) continue;
      const over = { zIndex: 1, position: 'relative' };
      board.querySelector(`[data-lane] [data-card="${number}"]`)?.animate([{ ...over, transform: `translate(${x}px, ${y}px)` }, { ...over, transform: 'none' }], { duration: LASTS_MS, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
  });
}
