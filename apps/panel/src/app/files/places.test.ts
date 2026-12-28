import { expect, it } from 'vitest';
import { placeOf } from './places';

const [API, WEB, ALL] = ['C:\\work\\shop-api', 'C:\\work\\shop-web', 'C:\\work'].map((path) => ({ path }));

it.each<[string, string, readonly ({ readonly path: string } | undefined)[], string]>([
  ['in the only folder', 'C:\\work\\shop-api\\src\\cart\\a.ts', [API], 'src/cart'],
  ['at the top of the only folder', 'C:\\work\\shop-api\\a.ts', [API], ''],
  ['in one of several', 'C:\\work\\shop-api\\src\\a.ts', [API, WEB], 'shop-api/src'],
  ['at the top of one of several', 'C:\\work\\shop-web\\a.ts', [API, WEB], 'shop-web'],
  ['in a folder that lies in another one: the nearer counts', 'C:\\work\\shop-api\\src\\a.ts', [ALL, API], 'shop-api/src'],
  ['somewhere else', 'C:\\Users\\me\\plans\\a.md', [API], 'C:\\Users\\me\\plans'],
])('where a file lies: %s', (_what, path, folders, place) => {
  expect(placeOf(path, folders.filter((folder) => folder !== undefined))).toBe(place);
});
