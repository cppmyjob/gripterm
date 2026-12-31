import { describe, expect, it } from 'vitest';
import { asWritten, diskOf, isWhole, mayLookAt } from './paths';

describe('a path on a Mac', () => {
  it('is whole when it begins at the root, and every program writes it in one way', () => {
    expect(['/Users/me/shop', 'shop', '~/shop', 'C:/shop'].map(isWhole)).toStrictEqual([true, false, false, false]);
    expect(asWritten('/c/shop')).toBe('/c/shop');
  });

  it('waits only for a disk that is not the one of the Mac', () => {
    expect(['/Volumes/Work disk/shop/a.ts', '/Volumes', '/Users/me/a.ts'].map(diskOf)).toStrictEqual(['/Volumes/Work disk', null, null]);
  });

  it.each(['/Users/me/a.ts', '/Volumes/Work/a.ts', '/networks/a.ts', '/homework/a.ts', '/Users/me/con', '/Users/me/a: b?.txt'])('may be looked at: %s', (file) => {
    expect(mayLookAt(file, [])).toBe(true);
  });

  it.each(['shop/a.ts', '/dev/random', '/dev', '/Users/me/a\0.ts', '/net/other/a.ts', '/Network/Servers/a.ts', '/home/me/a.ts', '/Users/../net/other/a.ts'])('may not be looked at: %s', (file) => {
    expect(mayLookAt(file, ['/Users/me'])).toBe(false);
  });

  it('may lie on another computer when the person has chosen a folder there', () => {
    expect([mayLookAt('/net/other/shop/a.ts', ['/net/other/shop']), mayLookAt('/net/third/a.ts', ['/net/other/shop'])]).toStrictEqual([true, false]);
  });
});
