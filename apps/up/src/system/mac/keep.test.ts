import { execFile } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { endTree } from './end-tree';
import { type Process, endConsole, familyOf, processes, stayUntilTold } from './keep';

vi.mock('node:child_process');
const SINCE = Date.parse('Wed Dec 30 23:11:46 2026');
const one = (pid: number, parent: number, group = pid, bornAt = SINCE): Process => ({ pid, parent, group, bornAt });
const numbers = (all: readonly Process[], known: number): readonly number[] => familyOf(all, new Set([known]), SINCE);
const row = ({ pid, parent, group }: Process): string => `  ${pid}  ${parent}  ${group} Wed Dec 30 23:11:46 2026    `;
type Prints = (file: string, args: readonly string[], how: object, done: (error: null, printed: string) => void) => void;
const asked = vi.mocked(execFile) as unknown as { readonly mock: { readonly lastCall?: readonly unknown[] }; mockImplementation: (prints: Prints) => void };
/** What the Mac says each time it is asked. After the last one there is nobody any more. */
function says(...times: readonly (readonly Process[])[]): void {
  const left = [...times];
  asked.mockImplementation((_file, _args, _how, done) => { done(null, (left.shift() ?? []).map(row).join('\n')); });
}

describe('the family of a program', () => {
  it('is what it has started, whoever stands between them, and everybody in a group one of them has begun', () => {
    const all = [one(10, 1), one(11, 10, 10), one(12, 11), one(13, 1, 12), one(14, 1), one(9, 1)];
    expect([numbers(all, 10), numbers(all, 12), numbers(all, 99)]).toStrictEqual([[10, 11, 12, 13], [12, 13], []]);
  });

  it('has nobody who is older than its first: a number is given again', () => {
    expect(numbers([one(10, 1), one(11, 10, 11, SINCE - 5000), one(12, 10, 12, SINCE - 900)], 10)).toStrictEqual([10, 12]);
  });

  it('is read from what the Mac prints about all its programs, with English days', async () => {
    says([one(10, 1), one(11, 10)]);
    expect([await processes({ HOME: '/me' }), await processes({})]).toStrictEqual([[one(10, 1), one(11, 10)], []]);
    expect(asked.mock.lastCall?.slice(0, 3)).toMatchObject(['/bin/ps', ['-axo', 'pid=,ppid=,pgid=,lstart='], { env: { LC_ALL: 'C' } }]);
  });
});

it('a program is ended with its whole family, also with those it starts in its last moment', async () => {
  const kills = vi.spyOn(process, 'kill').mockImplementation((pid) => { if (pid === 11) throw new Error('it has gone'); return true; });
  says([one(10, 1), one(11, 10)], [one(12, 1, 11)]);
  expect(await endTree({ pid: 10, since: SINCE, endedAt: null }, {})).toStrictEqual([10, 11, 12]);
  expect(kills.mock.calls).toStrictEqual([[10, 'SIGKILL'], [11, 'SIGKILL'], [12, 'SIGKILL']]);
  kills.mockClear();
  // It has ended, and somebody else may have its number now.
  says([one(10, 1), one(11, 1, 10)]);
  expect([await endTree({ pid: 10, since: SINCE, endedAt: SINCE + 1 }, {}), kills.mock.calls]).toStrictEqual([[11], [[11, 'SIGKILL']]]);
  kills.mockRestore();
});

describe('the end of a terminal', () => {
  it('is told to its group. Whoever goes by himself is waited for, and nobody else is touched', async () => {
    const [there, told] = [new Set([10, 11]), [] as unknown[]];
    const kills = vi.spyOn(process, 'kill').mockImplementation((pid, signal) => {
      if (signal !== 0) { told.push([pid, signal]); setTimeout(() => { there.clear(); }, 10); return true; }
      if (!there.has(pid)) throw new Error('it has gone');
      return true;
    });
    says([one(10, 1), one(11, 10)]);
    await endConsole(10, SINCE, {});
    expect(told).toStrictEqual([[-10, 'SIGHUP']]);
    kills.mockRestore();
  });

  it('is waited for no longer than some seconds. Then whoever is left is ended, with what he has started since', async () => {
    vi.useFakeTimers().setTimerTickMode('nextTimerAsync');
    const kills = vi.spyOn(process, 'kill').mockReturnValue(true);
    says([one(10, 1), one(11, 10)], [one(11, 1), one(12, 11)]);
    await endConsole(10, SINCE, {});
    expect(kills.mock.calls.filter(([, signal]) => signal !== 0)).toStrictEqual([[-10, 'SIGHUP'], [11, 'SIGKILL'], [12, 'SIGKILL']]);
    kills.mockRestore();
    vi.useRealTimers();
  });

  it('does not come with a key that somebody has pressed in the console of Gripterm', () => {
    const on = vi.spyOn(process, 'on').mockReturnThis();
    stayUntilTold();
    expect(on.mock.calls.map(([signal, listener]) => [signal, (listener as () => unknown)()])).toStrictEqual([['SIGHUP', undefined], ['SIGINT', undefined], ['SIGTERM', undefined]]);
    on.mockRestore();
  });
});
