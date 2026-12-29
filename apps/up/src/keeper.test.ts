import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FromKeeper, ToKeeper } from './terminals/keeper-messages';

/** The terminal library, without a terminal. */
const pty = vi.hoisted(() => {
  const heard: { text?: (text: string) => void; end?: (end: { exitCode: number }) => void } = {};
  return {
    heard,
    write: vi.fn<(text: string) => void>(), resize: vi.fn<(cols: number, rows: number) => void>(), kill: vi.fn<() => void>(), pause: vi.fn<() => void>(), resume: vi.fn<() => void>(),
    onData: vi.fn((listener: (text: string) => void) => { heard.text = listener; }), onExit: vi.fn((listener: (end: { exitCode: number }) => void) => { heard.end = listener; }),
    pid: 77,
  };
});
const spawn = vi.hoisted(() => vi.fn<(...args: readonly unknown[]) => unknown>());
vi.mock('node-pty', () => ({ spawn }));

const PROGRAM = { file: 'agent', args: ['--name=x'], folder: '/work', env: { A: '1' } };
const SIZE = { cols: 100, rows: 30 };

interface Keeper { readonly hear: (message: ToKeeper) => void; readonly orphan: () => void; readonly said: FromKeeper[]; readonly left: () => number }

/** Runs the file as a process of its own would, with the ends of that process in our hands. */
async function keeper(): Promise<Keeper> {
  const listeners = new Map<string, (message?: unknown) => void>();
  const said: FromKeeper[] = [];
  vi.spyOn(process, 'on').mockImplementation((event, listener) => { listeners.set(String(event), listener); return process; });
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  process.send = ((message: FromKeeper, sent?: () => void) => { said.push(message); sent?.(); return true; }) as NonNullable<typeof process.send>;
  vi.resetModules();
  await import('./keeper');
  return { hear: (message) => { listeners.get('message')?.(message); }, orphan: () => { listeners.get('disconnect')?.(); }, said, left: () => exit.mock.calls.length };
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  spawn.mockReturnValue(pty);
});

describe('the keeper of one terminal', () => {
  it('starts the program with its size, folder and environment, and tells its number', async () => {
    const { hear, said } = await keeper();
    hear({ kind: 'start', program: PROGRAM, size: SIZE });
    expect(spawn).toHaveBeenCalledWith('agent', ['--name=x'], { name: 'xterm-256color', cols: 100, rows: 30, cwd: '/work', env: { A: '1' } });
    expect(said).toStrictEqual([{ kind: 'started', pid: 77 }]);
  });

  it('says why a program could not start, and leaves', async () => {
    spawn.mockImplementation(() => { throw new Error('Cannot create process, error code: 267'); });
    const { hear, said, left } = await keeper();
    hear({ kind: 'start', program: PROGRAM, size: SIZE });
    expect(said).toStrictEqual([{ kind: 'failed', why: 'Cannot create process, error code: 267' }]);
    expect(left()).toBe(1);
  });

  it('carries what the program prints and what the person types', async () => {
    const { hear, said } = await keeper();
    hear({ kind: 'start', program: PROGRAM, size: SIZE });
    pty.heard.text?.('hello');
    hear({ kind: 'write', text: 'x' });
    hear({ kind: 'size', size: { cols: 80, rows: 20 } });
    hear({ kind: 'pause' });
    hear({ kind: 'resume' });
    expect(said.at(-1)).toStrictEqual({ kind: 'text', text: 'hello' });
    expect(pty.write).toHaveBeenCalledWith('x');
    expect(pty.resize).toHaveBeenCalledWith(80, 20);
    expect(pty.pause).toHaveBeenCalledTimes(1);
    expect(pty.resume).toHaveBeenCalledTimes(1);
  });

  it('tells the end of the program and leaves with it', async () => {
    const { hear, said, left } = await keeper();
    hear({ kind: 'start', program: PROGRAM, size: SIZE });
    pty.heard.end?.({ exitCode: 3 });
    expect(said.at(-1)).toStrictEqual({ kind: 'ended', code: 3 });
    expect(left()).toBe(1);
  });

  it('stops the program by leaving, and kills nobody: with the console gone the program can say goodbye', async () => {
    const { hear, left } = await keeper();
    hear({ kind: 'start', program: PROGRAM, size: SIZE });
    pty.heard.text?.('hello');
    hear({ kind: 'stop' });
    expect(left()).toBe(1);
    expect(pty.kill).not.toHaveBeenCalled();
  });

  it('waits with that until the program has come to its console, or it would run on without one. But not for ever', async () => {
    vi.useFakeTimers();
    const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
    const { hear, orphan, said, left } = await keeper();
    hear({ kind: 'start', program: PROGRAM, size: SIZE });
    hear({ kind: 'stop' });
    orphan();
    expect(left()).toBe(0);
    pty.heard.text?.('hello');
    expect([left(), said.at(-1)]).toStrictEqual([1, { kind: 'started', pid: 77 }]);
    expect(kill).not.toHaveBeenCalled();
    const silent = await keeper();
    silent.hear({ kind: 'start', program: PROGRAM, size: SIZE });
    silent.hear({ kind: 'stop' });
    const before = silent.left();
    // On a busy computer the console takes its time.
    vi.advanceTimersByTime(9999);
    expect(silent.left()).toBe(before);
    vi.advanceTimersByTime(1);
    expect(silent.left()).toBeGreaterThan(before);
    // It has not come to its console by then, so it would not hear that this one is closed.
    expect(kill.mock.calls).toStrictEqual([[77]]);
    vi.useRealTimers();
  });

  it('a size that comes when the program has just ended is no reason to fall', async () => {
    pty.resize.mockImplementationOnce(() => { throw new Error('Cannot resize a pty that has already exited'); });
    const { hear, said, left } = await keeper();
    hear({ kind: 'start', program: PROGRAM, size: SIZE });
    expect(() => { hear({ kind: 'size', size: { cols: 80, rows: 20 } }); }).not.toThrow();
    pty.heard.end?.({ exitCode: 0 });
    expect([said.at(-1), left()]).toStrictEqual([{ kind: 'ended', code: 0 }, 1]);
  });

  it('leaves the ended program alone', async () => {
    const { hear } = await keeper();
    hear({ kind: 'start', program: PROGRAM, size: SIZE });
    pty.heard.end?.({ exitCode: 0 });
    hear({ kind: 'write', text: 'x' });
    hear({ kind: 'size', size: SIZE });
    hear({ kind: 'stop' });
    expect(pty.write).not.toHaveBeenCalled();
    expect(pty.resize).not.toHaveBeenCalled();
    expect(pty.kill).not.toHaveBeenCalled();
  });

  it('does not outlive the one who started it', async () => {
    const { orphan, left } = await keeper();
    orphan();
    expect(left()).toBe(1);
  });
});
