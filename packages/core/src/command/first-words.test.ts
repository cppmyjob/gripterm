import { describe, expect, it } from 'vitest';
import { asWords } from './first-words';

const FAMILY = '\u{1F469}\u200D\u{1F469}\u200D\u{1F467}';
const HEART = '\u2764\uFE0F';
/** What joins letters and pictures, and what chooses the look of one. */
const JOINS = [0x20_0C, 0x20_0D, 0xFE_0E, 0xFE_0F];

describe('the first words for a new agent', () => {
  it.each([
    ['go as they are, with their rows and tabs', 'Check this:\n\t- the price of "SHOP-101", 100 %PATH%\n--all \u043F\u043B\u0430\u043D', 'Check this:\n\t- the price of "SHOP-101", 100 %PATH%\n--all \u043F\u043B\u0430\u043D'],
    ['end where the person sees them end', '\n  /run-it SHOP-101 \n\n', '/run-it SHOP-101'],
    ['have one kind of row, wherever they were copied', 'one\r\ntwo\rthree\u2028four\u2029five\u0085six', 'one\ntwo\nthree\nfour\nfive\nsix'],
    ['lose what nobody sees', '\uFEFF/run\u200B-it\u0000 SHOP\u00AD-101\u{E0041}\u{E0042}\u3164\u0007', '/run-it SHOP-101'],
    ['keep what joins letters and pictures', `\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645 ${FAMILY} ${HEART}`, `\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645 ${FAMILY} ${HEART}`],
    ['do not hide anything in what joins them', `a\uFE0F\uFE0E\uFE0Fb\u200D\u200Cc ${HEART}\uFE0F\u200D`, `a\uFE0Fbc ${HEART}`],
    ['may be none', ' \u200B\n', ''],
  ])('%s', (_what, text, words) => {
    expect(asWords(text)).toStrictEqual({ words });
  });

  it('nothing unseen gets through between two letters, whatever it is', () => {
    const through: string[] = [];
    for (let code = 0; code <= 0x10_FF_FF; code += 1) {
      const sign = String.fromCodePoint(code);
      const isSeen = !/[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(sign) || /[\n\t\r\u0085\u2028\u2029\u202A-\u202E\u2066-\u2069]/u.test(sign) || JOINS.includes(code);
      const said = asWords(`a${sign}b`);
      if (!isSeen && !('words' in said && said.words === 'ab')) through.push(code.toString(16));
    }
    expect(through).toStrictEqual([]);
  });

  it.each(['\u202A', '\u202E', '\u2066', '\u2069'])('are refused with a sign that turns their order round: the person has read something else', (sign) => {
    expect(asWords(`delete ${sign}everything`)).toStrictEqual({ refused: 'These words hold hidden signs that change their order on the screen. Write them without these signs.' });
  });

  it('are refused when they are longer than a start can carry', () => {
    expect(asWords(` ${'a'.repeat(8000)}\n`)).toStrictEqual({ words: 'a'.repeat(8000) });
    expect(asWords('a'.repeat(8001))).toStrictEqual({ refused: 'At most 8000 signs can go with the start. Write the task into a file and name that file here.' });
  });
});
