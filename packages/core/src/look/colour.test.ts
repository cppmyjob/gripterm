import { describe, expect, it } from 'vitest';
import { apart, contrast, greyer, inFull, isColour, isDark, isSolid, mix, over, strong, thin, thinner } from './colour';

describe('a colour', () => {
  it('is written with three digits or six, and with two more when what lies below shines through', () => {
    const all = ['#abc', '#AABBCC', '#aabbcc80', 'red', '#ab', '#abcd', 'aabbcc', '#ggg'];
    expect(all.map((text) => [isSolid(text), isColour(text)])).toStrictEqual([[true, true], [true, true], [false, true], ...Array.from({ length: 5 }, () => [false, false])]);
    expect(['#aBc', '#AABBCC', '#AABBCC80'].map(inFull)).toStrictEqual(['#aabbcc', '#aabbcc', '#aabbcc80']);
  });

  it('is as strong against another one as everybody measures it', () => {
    expect([contrast('#000000', '#ffffff'), contrast('#ffffff', '#ffffff'), Math.round(contrast('#767676', '#ffffff') * 100)]).toStrictEqual([21, 1, 454]);
    expect(['#10191e', '#777777', '#fcfdfd'].map(isDark)).toStrictEqual([true, false, false]);
  });

  it('can be mixed with another one, thinned, and made grey. Nothing of that leaves it as it was written', () => {
    expect([mix('#aBc', '#ffffff', 0), mix('#aabbcc', '#ffffff', 1), mix('#000000', '#ffffff', 0.5)]).toStrictEqual(['#aBc', '#ffffff', '#636363']);
    expect([greyer('#ff7a6a', 0), greyer('#ff7a6a', 1)]).toStrictEqual(['#ff7a6a', '#a8a8a8']);
    expect([thin('#aabbcc', 0.5), over('#ffffff80', '#000000'), over('#abcdef', '#000000')]).toStrictEqual(['#aabbcc80', '#808080', '#abcdef']);
    expect([apart('#123456', '#123456'), apart('#000000', '#ffffff') > 0.99]).toStrictEqual([0, true]);
  });
});

describe('a colour that is too weak to be read', () => {
  it('becomes lighter on dark paper and darker on light paper, no more than it has to, and stays the same colour', () => {
    const [onDark, onLight] = [strong('#b03020', ['#10191e', '#2d424f'], 4.5) ?? '', strong('#ff9a8a', ['#fcfdfd'], 4.5) ?? ''];
    expect([contrast(onDark, '#2d424f'), contrast(onLight, '#fcfdfd')].map((much) => much >= 4.5 && much < 4.7)).toStrictEqual([true, true]);
    expect([apart(onDark, greyer(onDark, 1)) > 0.1, apart(onLight, greyer(onLight, 1)) > 0.1]).toStrictEqual([true, true]);
    expect(strong('#e3ecf0', ['#10191e'], 7)).toBe('#e3ecf0');
  });

  it('goes the other way when there is no room on its own, becomes white when nothing less is enough, and there is none where white and black are both too weak', () => {
    expect([strong('#909090', ['#6a6a6a', '#7f7f7f'], 3), strong('#ff0000', ['#000000'], 21), strong('#ff0000', ['#000000', '#ffffff'], 4.5)]).toStrictEqual(['#202020', '#ffffff', null]);
  });
});

it('what lies thin below words is as strong as it may be while they can be read on it, and is not there when they never can', () => {
  const below = { papers: ['#10191e'], words: ['#9fb4be'], least: 4.5 };
  const veil = thinner('#ffffff80', below);
  expect([contrast('#9fb4be', over(veil, '#10191e')) >= 4.5, over(veil, '#10191e') === '#10191e', thinner('#ffffff10', below)]).toStrictEqual([true, false, '#ffffff10']);
  expect(thinner('#00000080', { ...below, words: ['#10191e'] })).toBe('#00000000');
});
