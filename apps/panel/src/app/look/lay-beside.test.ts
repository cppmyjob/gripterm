import { afterEach, describe, expect, it, vi } from 'vitest';
import { layBehind, layBeside } from './lay-beside';

/** Something of this size, and where it was laid. */
function made(width: number, height: number): HTMLElement {
  const one = document.createElement('div');
  vi.spyOn(one, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, width, height));
  return one;
}
const placeOf = ({ style: { left, top } }: HTMLElement): readonly string[] => [left, top];
afterEach(() => { vi.restoreAllMocks(); });

describe('something that is laid beside what it is about', () => {
  it('stands behind the last word of a row, in the middle of it, when there is room', () => {
    const button = made(100, 30);
    const row = new DOMRect(40, 200, 60, 20);
    expect([layBehind(button, { row, free: 300, end: 422, scale: 1 }), placeOf(button)]).toStrictEqual([true, ['314px', '195px']]);
    expect([layBehind(button, { row, free: 300, end: 421, scale: 1 }), layBehind(button, { row, free: 300, end: 999, scale: 2 }), placeOf(button)]).toStrictEqual([false, true, ['157px', '97.5px']]);
  });

  it('or below it, and above it where there is no room below', () => {
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(400);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(500);
    const list = made(100, 60);
    layBeside(list, new DOMRect(450, 100, 10, 20), 1);
    const below = placeOf(list);
    layBeside(list, new DOMRect(40, 350, 10, 20), 1);
    expect([below, placeOf(list)]).toStrictEqual([['392px', '124px'], ['40px', '286px']]);
  });
});
