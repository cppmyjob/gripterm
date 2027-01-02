import { expect, it, vi } from 'vitest';
import { type Measure, fontsHere, lettersWith, measureIn, usualFont, whyNotFont } from './letters';

/** A computer with these fonts. Of the last one each letter has a width of its own. */
const HERE = ['Consolas', 'Hack', 'Georgia'];
const measure: Measure = (words, font, behind) => {
  if (!HERE.includes(font)) return behind === 'serif' ? 400 : 500;
  return font === 'Georgia' && words.startsWith('i') ? 100 : 300;
};

it('the font of the person stands before those that everybody has, whatever its name is', () => {
  expect([lettersWith(), lettersWith('Hack'), lettersWith('A "b"')]).toStrictEqual([
    '"Signs", "Cascadia Mono", Consolas, Menlo, monospace', '"Signs", "Hack", "Cascadia Mono", Consolas, Menlo, monospace', '"Signs", "A \\"b\\"", "Cascadia Mono", Consolas, Menlo, monospace',
  ]);
});

it('only those are offered that are on this computer and have letters of one width, and it is said why another one cannot be taken', () => {
  expect([fontsHere(measure), usualFont(measure)]).toStrictEqual([['Consolas', 'Hack'], 'Consolas']);
  expect([whyNotFont('Hack', measure), whyNotFont('Fira', measure), whyNotFont('Georgia', measure)]).toStrictEqual([
    null, 'There is no font \u201CFira\u201D on this computer.', 'The letters of \u201CGeorgia\u201D are not all as wide as each other, and a terminal needs that.',
  ]);
});

it('the browser measures them, and where it cannot draw no font is known and the usual one is the first', () => {
  const asked: string[] = [];
  const drawing = { font: '', measureText: (words: string): object => { asked.push(`${words} in ${drawing.font}`); return { width: 7 }; } };
  const draw = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawing as unknown as CanvasRenderingContext2D);
  expect([measureIn(document)('abc', 'Hack', 'serif'), asked]).toStrictEqual([7, ['abc in 72px "Hack", serif']]);
  draw.mockReturnValue(null);
  const nothing = measureIn(document);
  expect([fontsHere(nothing), usualFont(nothing)]).toStrictEqual([[], 'Cascadia Mono']);
  draw.mockRestore();
});
