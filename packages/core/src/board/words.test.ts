import { expect, it } from 'vitest';
import { saidOf } from './words';

it.each<[string, string, string, string]>([
  ['the name of the card', '/review {name}', 'SHOP-101 coupon field', '/review SHOP-101 coupon field'],
  ['more than once, and however it is written', 'Look at {name}. Call it {Name}', 'SHOP-101', 'Look at SHOP-101. Call it SHOP-101'],
  ['nothing where there is no name yet', '/review {name}', '  ', '/review'],
  ['what nobody has made a place for', '/review', 'SHOP-101', '/review'],
])('the words of a stage have %s', (_what, say, name, said) => {
  expect(saidOf(say, name)).toBe(said);
});

it('with a name they are not longer than a line can be that is sent. The name is cut, and no sign of it in the middle', () => {
  const [one, two] = [saidOf(`{name} ${'x'.repeat(480)}`, 'y'.repeat(60)), saidOf(`{name}{name}${'x'.repeat(478)}`, '\u{1F4B3}'.repeat(20))];
  expect([one.length, one.startsWith(`${'y'.repeat(19)} x`), two]).toStrictEqual([500, true, `${'\u{1F4B3}'.repeat(10)}${'x'.repeat(478)}`]);
  expect(saidOf(`{name}${'x'.repeat(500)}`, 'SHOP-101')).toBe('x'.repeat(500));
});
