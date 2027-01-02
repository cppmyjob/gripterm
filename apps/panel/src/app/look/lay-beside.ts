/** From the edge of the window, and from what it is about. */
const SPACE = 8;
const APART = 4;

/** From the last word of a row to a button behind it. */
const BEHIND = 14;
/** Lays a button behind the last word of a row, where it covers nothing. Tells whether there is room for that before `end`. */
export function layBehind(button: HTMLElement, { row: { top, bottom }, free, end, scale }: { readonly row: DOMRect; readonly free: number; readonly end: number; readonly scale: number }): boolean {
  const { width, height } = button.getBoundingClientRect();
  button.style.left = `${(free + BEHIND) / scale}px`;
  button.style.top = `${((top + bottom - height) / 2) / scale}px`;
  return free + BEHIND + width + SPACE <= end;
}

/** Lays a list below what it is about, or above that when there is no room. When there is none on either side it covers that, and all of it is seen. `scale` is how large everything is but the terminals: the points of the screen do not know of that. */
export function layBeside(list: HTMLElement, { left, top, bottom }: DOMRect, scale: number): void {
  const [{ width, height }, { clientWidth, clientHeight }] = [list.getBoundingClientRect(), list.ownerDocument.documentElement];
  const [below, above, lowest] = [bottom + APART, top - height - APART, clientHeight - height - SPACE];
  const covering = above >= SPACE ? above : Math.max(SPACE, lowest);
  list.style.left = `${Math.max(SPACE, Math.min(left, clientWidth - width - SPACE)) / scale}px`;
  list.style.top = `${(below <= lowest ? below : covering) / scale}px`;
}
