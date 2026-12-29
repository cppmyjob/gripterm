import { describe, expect, it } from 'vitest';
import { AGENTS } from './agents';

const DARK = 0.04045;
/** Red, green and blue from 0 to 1. */
const partsOf = (colour: string): readonly number[] => [1, 3, 5].map((from) => Number.parseInt(colour.slice(from, from + 2), 16) / 255);
/** How much light it gives, as the rules for readable pages count it. */
function lightOf(colour: string): number {
  const [red = 0, green = 0, blue = 0] = partsOf(colour).map((part) => (part <= DARK ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

describe('the marks of the agents', () => {
  const marks = AGENTS.map(({ mark }) => mark);

  it('are two letters each, and nobody has those of another one', () => {
    const letters = marks.map((mark) => mark?.letters ?? '');
    expect([letters.every((one) => /^[A-Z][A-Za-z]$/u.test(one)), new Set(letters).size]).toStrictEqual([true, AGENTS.length]);
  });

  it('can be read, and none has a warm colour: that means somebody waits', () => {
    for (const mark of marks) {
      const [ground, ink] = [mark?.ground ?? '', mark?.ink ?? ''];
      expect((lightOf(ink) + 0.05) / (lightOf(ground) + 0.05)).toBeGreaterThan(4.5);
      for (const [red = 1, , blue = 0] of [partsOf(ground), partsOf(ink)]) expect(blue).toBeGreaterThan(red);
    }
  });
});
