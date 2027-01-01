import { expect, it } from 'vitest';
import { iconOf } from './icons';

it('an icon goes by the whole name, the longest ending, or the last one. What nobody knows has the usual one', () => {
  const same = (one: string, other: string): boolean => iconOf(one).sign === iconOf(other).sign && iconOf(one).colour === iconOf(other).colour;
  expect([same('a.ts', 'B.TS'), same('a.ts', 'a.js'), same('tsconfig.json', 'other.json'), same('a.b.ts', 'c.ts'), same('nobody.knows', 'noending'), same('.gitignore', 'a.txt')]).toStrictEqual([true, false, false, true, true, false]);
  expect(iconOf('noending')).toStrictEqual({ sign: '\uE023', colour: 'var(--file)' });
  expect(iconOf('a.ts').colour).toBe('#519aba');
});
