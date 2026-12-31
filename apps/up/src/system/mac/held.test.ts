import { execFileSync } from 'node:child_process';
import { readlinkSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { findBrowser, holdsProfile, runsTerminals } from './held';

vi.mock('node:child_process');
vi.mock('node:fs');
const says = (printed: string): void => { vi.mocked(execFileSync).mockReturnValueOnce(printed); };

describe('the browser', () => {
  it('is Chrome or Edge, among the programs of all or of the person', () => {
    const [chrome, edge] = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/me/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'];
    const found = (...there: readonly string[]): string | null => findBrowser({ HOME: '/me' }, (file) => there.includes(file));
    expect([found(chrome, edge), found(edge), found(), findBrowser({}, (file) => file === edge)]).toStrictEqual([chrome, edge, null, null]);
  });

  it('has its window open with a folder when it leaves its number there and runs with it. A number that somebody else has now says nothing', () => {
    vi.mocked(readlinkSync).mockReturnValue('my-mac.local-1293');
    says('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --user-data-dir=/data/browser');
    expect(holdsProfile('/data/browser')).toBe(true);
    expect(vi.mocked(execFileSync).mock.lastCall?.slice(0, 2)).toStrictEqual(['/bin/ps', ['-p', '1293', '-o', 'command=']]);
    says('/usr/bin/vim');
    expect(holdsProfile('/data/browser')).toBe(false);
    vi.mocked(execFileSync).mockImplementationOnce(() => { throw new Error('nobody has this number'); });
    expect(holdsProfile('/data/browser')).toBe(false);
    vi.mocked(readlinkSync).mockReturnValueOnce('strange');
    vi.mocked(readlinkSync).mockImplementationOnce(() => { throw new Error('there is none'); });
    expect([holdsProfile('/data/browser'), holdsProfile('/data/browser')]).toStrictEqual([false, false]);
  });
});

it('the terminals of a copy of the program are known by their keepers', () => {
  for (const folder of ['/lib/gripterm', '/lib/other']) says(`/bin/zsh\nnode ${folder}/keeper.mjs\n`.replaceAll('/', process.platform === 'win32' ? '\\' : '/'));
  expect([runsTerminals('/lib/gripterm'), runsTerminals('/lib/gripterm')]).toStrictEqual([true, false]);
});
