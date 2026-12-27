import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGENTS } from './agents';
import type { UpOptions } from './up';
import type { update as realUpdate } from './update/update';

const up = vi.hoisted(() => vi.fn<(options: UpOptions) => Promise<number>>());
const update = vi.hoisted(() => vi.fn<typeof realUpdate>());
vi.mock('./up', () => ({ up }));
vi.mock('./update/update', () => ({ update }));
const { main } = await import('./main');

/** Said to be there, and it is not: no test opens a window in front of somebody. */
const EDGE = 'C:\\nowhere\\Microsoft\\Edge\\Application\\msedge.exe';
const ENV = { 'ProgramFiles(x86)': 'C:\\nowhere' };

async function run(args: readonly string[], env: Readonly<Record<string, string>> = ENV): Promise<{ readonly code: number; readonly said: string; readonly options: UpOptions | undefined }> {
  const said: string[] = [];
  up.mockResolvedValue(0);
  const code = await main(args, { env, say: (line) => { said.push(line); }, exists: (file) => file === EDGE });
  return { code, said: said.join('\n'), options: up.mock.calls.at(-1)?.[0] };
}
afterEach(() => { vi.clearAllMocks(); });

describe('the command line', () => {
  it('up opens the window, and says how to end it', async () => {
    const { code, said, options } = await run(['up']);
    expect(code).toBe(0);
    expect(said).toContain('Close the window to stop the agents.');
    expect(said).toContain('They end with this console too, and then nobody asks.');
    expect(options?.agents).toBe(AGENTS);
    expect(options?.keeperFile).toMatch(/keeper\.mjs$/u);
    expect(options?.pageFolder).toMatch(/page$/u);
  });

  it('the window is drawn by the browser that was found', async () => {
    const { options } = await run(['up'], { ...ENV, GRIPTERM_WINDOW_ARGS: ' --one  --two ' });
    const end = await new Promise((resolve) => { options?.openWindow('http://127.0.0.1:1/', 'C:\\nowhere').onEnd(resolve); });
    expect(end).toBeNull();
  });

  it('speaks to the person in the console', async () => {
    const written = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    expect(await main(['--help'])).toBe(0);
    expect(written.mock.calls.join()).toContain('gripterm up');
    written.mockRestore();
  });

  it('a new terminal starts where the person was, also when pnpm has moved us', async () => {
    expect((await run(['up'], { ...ENV, INIT_CWD: 'C:\\work' })).options?.folder).toBe('C:\\work');
    expect((await run(['up'])).options?.folder).toBe(process.cwd());
  });

  it.each([[['update'], null], [['update', '0.1.0'], '0.1.0']])('%j updates this copy, in the data folder of the window', async (args, wanted) => {
    update.mockResolvedValue(5);
    const { code } = await run(args, { ...ENV, GRIPTERM_HOME: 'C:\\data' });
    expect(code).toBe(5);
    expect(update.mock.lastCall?.[0]).toMatchObject({ wanted, version: '0.0.0', folder: import.meta.dirname, data: 'C:\\data' });
    expect(up).not.toHaveBeenCalled();
  });

  it.each(['SIGINT', 'SIGBREAK'])('%s does not stop an update halfway, and the person hears why', async (event) => {
    const said: string[] = [];
    const listeners = new Map<string | symbol, () => void>();
    const on = vi.spyOn(process, 'on').mockImplementation((name, listener) => { listeners.set(name, listener); return process; });
    update.mockResolvedValue(0);
    await main(['update'], { env: ENV, say: (line) => { said.push(line); }, exists: () => false });
    expect(listeners.size).toBe(0);
    update.mock.lastCall?.[0].halfway();
    listeners.get(event)?.();
    expect(said).toStrictEqual(['npm cannot be stopped halfway. It takes a few seconds.']);
    on.mockRestore();
  });

  it('says which version it is, and what it was built from: here it was not built at all. The window knows it too', async () => {
    expect(await run(['--version'])).toMatchObject({ code: 0, said: 'gripterm 0.0.0 (sources)' });
    expect((await run(['up'])).options?.version).toStrictEqual({ number: '0.0.0', commit: 'sources' });
  });

  it.each([[['--help'], 0], [[], 2], [['down'], 2], [['up', 'more'], 2], [['--version', 'more'], 2], [['update', '0.1.0', 'more'], 2]])('%j shows how to use it', async (args, code) => {
    const shown = await run(args);
    expect(shown.code).toBe(code);
    expect(shown.said).toMatch(/gripterm up .*gripterm update /su);
    expect(up).not.toHaveBeenCalled();
  });

  it('without a browser there is no window', async () => {
    const { code, said } = await run(['up'], {});
    expect(code).toBe(1);
    expect(said).toContain('Gripterm needs Microsoft Edge or Google Chrome to draw its window.');
    expect(up).not.toHaveBeenCalled();
  });
});

describe('the end from outside', () => {
  it.each<[string, readonly unknown[]]>([
    ['SIGINT', [0]], ['SIGTERM', [0]], ['SIGHUP', [0]], ['SIGBREAK', [0]],
    ['uncaughtException', [1, 'nobody thought of this']], ['unhandledRejection', [1, 'nobody thought of this']],
  ])('%s stops the program in order', async (event, how) => {
    const listeners = new Map<string | symbol, (...args: readonly unknown[]) => void>();
    const on = vi.spyOn(process, 'on').mockImplementation((name, listener) => { listeners.set(name, listener); return process; });
    const { options } = await run(['up']);
    const stop = vi.fn();
    options?.onStop(stop);
    listeners.get(event)?.(new Error('nobody thought of this'));
    expect(stop.mock.calls).toStrictEqual([how]);
    on.mockRestore();
  });

  it('the first reason counts, also when it is no error at all', async () => {
    const listeners = new Map<string | symbol, (...args: readonly unknown[]) => void>();
    const on = vi.spyOn(process, 'on').mockImplementation((name, listener) => { listeners.set(name, listener); return process; });
    const { options } = await run(['up']);
    const stop = vi.fn();
    options?.onStop(stop);
    listeners.get('unhandledRejection')?.('only words');
    expect(stop).toHaveBeenCalledWith(1, 'only words');
    on.mockRestore();
  });
});
