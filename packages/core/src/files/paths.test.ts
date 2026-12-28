import { describe, expect, it } from 'vitest';
import { eachOnce, lastPart, samePath, wayTo } from './paths';

describe('the way from a folder to something in it', () => {
  it.each([
    ['C:\\work', 'C:\\work\\src\\a.ts', 'src/a.ts'],
    ['C:\\work\\', 'c:/Work/a.ts', 'a.ts'],
    ['C:\\work', 'C:\\work', ''],
    ['/work', '/work/src/a.ts', 'src/a.ts'],
    ['\\\\server\\share\\work', '\\\\SERVER\\share\\work\\a.ts', 'a.ts'],
  ])('%s to %s', (folder, file, way) => {
    expect(wayTo(folder, file)).toBe(way);
  });

  it.each([
    ['another folder that begins alike', 'C:\\work', 'C:\\work-secret\\a.ts'],
    ['the folder above', 'C:\\work\\src', 'C:\\work\\a.ts'],
    ['another drive', 'C:\\work', 'D:\\work\\a.ts'],
    ['where large letters are not small ones', '/work', '/Work/a.ts'],
  ])('there is none to %s', (_what, folder, file) => {
    expect(wayTo(folder, file)).toBeNull();
  });
});

it('the last part of a path is what a person calls it', () => {
  expect(['C:\\work\\a.ts', '/work/src/', 'a.ts', 'C:\\', '/'].map(lastPart)).toStrictEqual(['a.ts', 'src', 'a.ts', 'C:', '']);
});

it('one place written in two ways is one place', () => {
  expect([samePath('C:\\Work', 'c:/work/'), samePath('/Work', '/work'), samePath('C:\\work', 'C:\\work\\src')]).toStrictEqual([true, false, false]);
  expect(eachOnce(['C:\\work', 'D:\\work', 'c:/Work', 'C:\\work\\src'])).toStrictEqual(['C:\\work', 'D:\\work', 'C:\\work\\src']);
});
