import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import type { FromKeeper, ToKeeper } from './keeper-messages';
import { KeptProgram } from './kept-program';

/** A keeper that is no process at all, so that things can happen to it in any order. */
const keeper = vi.hoisted(() => ({ now: null as EventEmitter | null, told: [] as ToKeeper[] }));
vi.mock('node:child_process', () => ({
  fork: () => {
    keeper.now = Object.assign(new EventEmitter(), { connected: true, pid: 1, send: (message: ToKeeper) => { keeper.told.push(message); return true; }, kill: () => true });
    return keeper.now;
  },
}));

afterEach(() => { vi.restoreAllMocks(); });

function start(): { readonly program: KeptProgram; readonly say: (message: FromKeeper) => void; readonly happens: (event: string, what?: unknown) => void; readonly heard: string[] } {
  const heard: string[] = [];
  const program = new KeptProgram('keeper.js', { file: 'x', args: [], folder: '/', env: {} }, { cols: 80, rows: 24 }, {
    started: (pid) => { heard.push(`started ${pid}`); }, text: (text) => { heard.push(text); }, ended: (code, why) => { heard.push(`ended ${code} ${why}`); },
  });
  expect(program.keeperPid).toBe(1);
  return { program, heard, say: (message) => { keeper.now?.emit('message', message); }, happens: (event, what) => { keeper.now?.emit(event, what); } };
}

it('a keeper that cannot even be started ends its own terminal and no other', () => {
  const { heard, happens } = start();
  happens('error', new Error('spawn ENOMEM'));
  expect(heard).toStrictEqual(['ended null spawn ENOMEM']);
});

it('one that does not go is taken away after two seconds, and much later when its console has not said a word yet: its program would stay', () => {
  vi.useFakeTimers();
  const kills = (spoken: boolean): readonly number[] => {
    const { program, say } = start();
    const kill = vi.fn();
    Object.assign(keeper.now ?? {}, { kill });
    if (spoken) say({ kind: 'text', text: 'hello' });
    program.stop();
    return [2000, 9999, 1].map((ms) => { vi.advanceTimersByTime(ms); return kill.mock.calls.length; });
  };
  expect([kills(true), kills(false)]).toStrictEqual([[1, 1, 1], [0, 0, 1]]);
  vi.useRealTimers();
});

it('its last words count, also when they arrive after it has gone', () => {
  const { heard, say, happens } = start();
  happens('exit', 0);
  say({ kind: 'text', text: 'bye' });
  say({ kind: 'ended', code: 0 });
  happens('close', 0);
  expect(heard).toStrictEqual(['bye', 'ended 0 null']);
});

it.each([['win32', '\u001B[0;0;8470;1;0;1_\u001B[0;0;8470;0;0;1_'], ['linux', '\u2116']] as const)('a sign that is on no key goes to the console of %s as that console wants it', (system, written) => {
  const { program } = start();
  vi.spyOn(process, 'platform', 'get').mockReturnValue(system);
  program.write('\u2116');
  expect(keeper.told.at(-1)).toStrictEqual({ kind: 'write', text: written });
});
