import { describe, expect, it } from 'vitest';
import { asWritten, driveOf, isWhole, mayLookAt } from './paths';

describe('paths that are looked at', () => {
  it.each(['C:\\work\\a.ts', 'c:/work/[id]/a b.ts', 'C:\\work\\console.log', 'C:\\work\\.env'])('%s', (file) => {
    expect(mayLookAt(file, [])).toBe(true);
  });

  it('a share the person works on', () => {
    expect(mayLookAt('\\\\server\\share\\shop\\a.ts', ['\\\\server\\share\\shop'])).toBe(true);
  });
});

describe('paths nobody looks at, whoever has named them', () => {
  it.each([
    ['one that is not whole', 'work\\a.ts'],
    ['one from nowhere', 'C:a.ts'],
    ['another computer: Windows would tell it who the person is', '\\\\server\\share\\a.ts'],
    ['the same, written in another way', '//server/share/a.ts'],
    ['a device', '\\\\.\\PhysicalDrive0'],
    ['a device with an ordinary name, that would be waited for without an end', 'C:\\work\\con'],
    ['also with an ending', 'C:\\work\\NUL.txt'],
    ['also in the middle', 'C:\\aux\\a.ts'],
    ['a stream behind a file', 'C:\\work\\a.txt:hidden'],
    ['signs no name can have', 'C:\\work\\a?.ts'],
    ['a name Windows reads as another one', 'C:\\work\\a.ts.'],
  ])('%s', (_what, file) => {
    expect(mayLookAt(file, ['C:\\work'])).toBe(false);
  });
});

it('a path is whole when it says on which drive it begins, or on which computer', () => {
  expect(['C:\\shop', 'c:/shop', '\\\\server\\share', 'shop', '\\shop', 'C:shop', '/c/shop'].map(isWhole)).toStrictEqual([true, true, true, false, false, false, false]);
});

it('the shell of git writes a drive in its own way, and it is understood', () => {
  expect([asWritten('/c/shop/a.ts'), asWritten('src/a.ts'), asWritten('/work/a.ts')]).toStrictEqual(['c:/shop/a.ts', 'src/a.ts', '/work/a.ts']);
});

it('the drive of a path is known by its letter, and a share has none', () => {
  expect([driveOf('z:/a.ts'), driveOf('\\\\server\\share\\a.ts')]).toStrictEqual(['Z:\\', null]);
});
