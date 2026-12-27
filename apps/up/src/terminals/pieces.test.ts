import { describe, expect, it } from 'vitest';
import { Pieces } from './pieces';

const ESC = '\u001B';
const BEL = '\u0007';

describe('output is cut only between whole sequences', () => {
  it.each([
    ['plain words', 'one two', 'one two'],
    ['a whole colour', `${ESC}[31mred`, `${ESC}[31mred`],
    ['a colour cut in the middle', `one ${ESC}[3`, 'one '],
    ['only the first sign of something', `one${ESC}`, 'one'],
    ['a title that has not ended', `one${ESC}]0;my ti`, 'one'],
    ['a title that ended with a bell', `${ESC}]0;title${BEL}x`, `${ESC}]0;title${BEL}x`],
    ['a title that ended with its other ending', `${ESC}]0;title${ESC}\\`, `${ESC}]0;title${ESC}\\`],
    ['a title cut inside its ending', `one${ESC}]0;title${ESC}`, 'one'],
    ['a character set that has not been named', `one${ESC}(`, 'one'],
    ['half of a sign made of two halves', 'one\uD83D', 'one'],
  ])('%s', (_what, text, whole) => {
    expect(new Pieces().push(text)).toBe(whole);
  });

  it('gives back the rest when it is whole', () => {
    const pieces = new Pieces();
    expect([pieces.push(`one ${ESC}[3`), pieces.push('1mred'), pieces.push(' two')]).toStrictEqual(['one ', `${ESC}[31mred`, ' two']);
  });

  it('loses nothing, wherever the cut falls', () => {
    const text = `a${ESC}[1;31mb${ESC}]0;t${ESC}\\c\u{1F642}d${ESC}(Be${ESC}[?25l${ESC}]8;;http://x${BEL}f${ESC}]8;;${BEL}`;
    for (let at = 0; at <= text.length; at += 1) {
      const pieces = new Pieces();
      expect(pieces.push(text.slice(0, at)) + pieces.push(text.slice(at))).toBe(text);
    }
  });

  it('does not wait for ever for an ending that does not come', () => {
    const endless = `${ESC}]52;c;${'x'.repeat(200_000)}`;
    expect(new Pieces().push(endless)).toBe(endless);
  });
});
