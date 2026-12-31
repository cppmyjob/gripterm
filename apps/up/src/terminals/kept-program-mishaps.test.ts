import { EventEmitter } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { here } from '../system/here';
import type { FromKeeper, ToKeeper } from './keeper-messages';
import { KeptProgram } from './kept-program';

/** What is looked at here is how Windows has it, on whichever system the test runs. */
vi.mock('../system/here', async (original) => ({ ...await original<object>(), here: (await import('../system/windows')).WINDOWS }));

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

it('one that does not go is taken away after two seconds, and much later when its console has not said a word yet. Then its program goes first: it would stay', () => {
  vi.useFakeTimers();
  const goes: string[] = [];
  vi.spyOn(process, 'kill').mockImplementation((pid) => { goes.push(`program ${pid}`); throw new Error('It has gone already.'); });
  const after = (messages: readonly FromKeeper[]): readonly number[] => {
    const { program, say } = start();
    goes.length = 0;
    Object.assign(keeper.now ?? {}, { kill: () => { goes.push('keeper'); return true; } });
    for (const message of messages) say(message);
    program.stop();
    return [2000, 9999, 1].map((ms) => { vi.advanceTimersByTime(ms); return goes.length; });
  };
  const started = { kind: 'started', pid: 77 } as const;
  expect([after([started, { kind: 'text', text: 'hello' }]), goes]).toStrictEqual([[1, 1, 1], ['keeper']]);
  expect([after([started]), goes]).toStrictEqual([[0, 0, 2], ['program 77', 'keeper']]);
  // Nobody knows its number yet, or it has gone and the number may be of somebody else.
  expect([after([]), goes]).toStrictEqual([[0, 0, 1], ['keeper']]);
  expect([after([started, { kind: 'ended', code: 0 }]), goes]).toStrictEqual([[0, 0, 1], ['keeper']]);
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

it('what is typed goes to the console as this system gives it, and each terminal has keys of its own', () => {
  const made = vi.spyOn(here, 'newKeys').mockReturnValue({ from: (text) => `as this system gives ${text}` });
  const { program } = start();
  start();
  program.write('\u2116');
  expect([keeper.told.at(-1), made.mock.calls.length]).toStrictEqual([{ kind: 'write', text: 'as this system gives \u2116' }, 2]);
});
