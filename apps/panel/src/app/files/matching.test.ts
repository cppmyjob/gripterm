import { describe, expect, it } from 'vitest';
import { MOST_FOUND, known, matching } from './matching';

const SHOP = known([{ path: 'C:\\shop', files: ['src/cart/cart.ts', 'src/cart/total.ts', 'docs/The Plan.md', 'src/plans/index.ts', 'cartoon.png'] }, { path: 'C:\\api', files: ['cart.ts'] }]);
const found = (words: string): readonly string[] => matching(SHOP, words).found;

describe('looking for a file by its name', () => {
  it('those whose name begins with it come first, then those that have it, then those in such a folder', () => {
    expect(found('cart')).toStrictEqual(['C:\\api\\cart.ts', 'C:\\shop\\cartoon.png', 'C:\\shop\\src\\cart\\cart.ts', 'C:\\shop\\src\\cart\\total.ts']);
    expect(found('PLAN')).toStrictEqual(['C:\\shop\\docs\\The Plan.md', 'C:\\shop\\src\\plans\\index.ts']);
  });

  it('several words can stand anywhere, and a path is written either way', () => {
    expect([found('cart total'), found('src\\cart\\to'), found('src/plans ind'), found('nothing')]).toStrictEqual([['C:\\shop\\src\\cart\\total.ts'], ['C:\\shop\\src\\cart\\total.ts'], ['C:\\shop\\src\\plans\\index.ts'], []]);
  });

  it('a long list is cut, and counted', () => {
    const many = known([{ path: '/shop', files: Array.from({ length: 150 }, (_, file) => `a${file}.ts`) }]);
    const { found: all, inAll } = matching(many, 'a');
    expect([all.length, inAll, all[0]]).toStrictEqual([MOST_FOUND, 150, '/shop/a0.ts']);
  });
});
