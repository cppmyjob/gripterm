import { closeSync, mkdirSync, openSync, rmSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { meetingPoint, takePlace } from './only-place';

vi.mock('node:fs', { spy: true });
beforeEach(() => { vi.clearAllMocks(); vi.mocked(mkdirSync).mockReturnValue(undefined); vi.mocked(rmSync).mockReturnValue(undefined); vi.mocked(closeSync).mockReturnValue(undefined); });

describe('the only program on a folder', () => {
  it('meets others in that folder, or in a place with a short name when its own is too long for that', () => {
    const long = `/Users/me/${'very long '.repeat(10)}`;
    expect(meetingPoint('/Users/me/Library/Application Support/Gripterm')).toBe('/Users/me/Library/Application Support/Gripterm/meet');
    expect(meetingPoint(long)).toMatch(/^\/tmp\/gripterm-[\da-f]{16}$/u);
    expect(meetingPoint(long)).not.toBe(meetingPoint(`${long}2`));
  });

  it('has a file there for itself alone, and what one before it has left is thrown away. It gives the file back when it goes', () => {
    vi.mocked(openSync).mockReturnValue(7);
    const free = takePlace('/data');
    expect([vi.mocked(openSync).mock.lastCall?.[0], vi.mocked(rmSync).mock.lastCall]).toStrictEqual([expect.stringMatching(/data.lock$/u), ['/data/meet', { force: true }]]);
    // The sign that nobody else may open it (O_EXLOCK).
    expect(Number(vi.mocked(openSync).mock.lastCall?.[1]) & 0x20).toBe(0x20);
    expect(closeSync).not.toHaveBeenCalled();
    free?.();
    free?.();
    expect(vi.mocked(closeSync).mock.calls).toStrictEqual([[7]]);
  });

  it('is another one when that has the file, and what else goes wrong is told', () => {
    const fails = (code: string): void => { vi.mocked(openSync).mockImplementationOnce(() => { throw Object.assign(new Error(code), { code }); }); };
    fails('EAGAIN');
    expect(takePlace('/data')).toBeNull();
    fails('EACCES');
    expect(() => takePlace('/data')).toThrow('EACCES');
    expect(rmSync).not.toHaveBeenCalled();
  });
});
