import { describe, expect, it } from 'vitest';
import { mayLookAt } from './local-path';

describe('paths that are looked at', () => {
  it.each(['C:\\work\\a.ts', 'c:/work/[id]/a b.ts', 'C:\\work\\console.log', 'C:\\work\\.env'])('%s', (file) => {
    expect(mayLookAt(file, [], true)).toBe(true);
  });

  it('a share the person works on', () => {
    expect(mayLookAt('\\\\server\\share\\shop\\a.ts', ['\\\\server\\share\\shop'], true)).toBe(true);
  });

  it('on another system everything that is whole', () => {
    expect([mayLookAt('/work/a:b', [], false), mayLookAt('work/a', [], false)]).toStrictEqual([true, false]);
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
    expect(mayLookAt(file, ['C:\\work'], true)).toBe(false);
  });
});
