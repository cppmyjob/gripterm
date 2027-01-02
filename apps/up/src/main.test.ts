import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGENTS } from './agents';
import { FolderWindow } from './system/windows/folder-window';
import type { showMessage as realMessage } from './system/windows/message';
import type { shortcut as realShortcut } from './system/windows/shortcut';
import type { UpOptions } from './up';
import type { update as realUpdate } from './update/update';

const up = vi.hoisted(() => vi.fn<(options: UpOptions) => Promise<number>>());
const update = vi.hoisted(() => vi.fn<typeof realUpdate>());
/** No test puts anything on the desktop of somebody, or a message in front of them. */
const shortcut = vi.hoisted(() => vi.fn<typeof realShortcut>());
const showMessage = vi.hoisted(() => vi.fn<typeof realMessage>());
vi.mock('./system/windows/shortcut', () => ({ shortcut }));
vi.mock('./system/windows/message', () => ({ showMessage }));
const whyNotHere = vi.hoisted(() => vi.fn<() => string | null>(() => null));
/** The commands are the same everywhere. What is looked at here is how Windows has them. */
vi.mock('./system/here', async (original) => ({ ...await original<object>(), here: (await import('./system/windows')).WINDOWS, whyNotHere }));
vi.mock('./up', () => ({ up }));
vi.mock('./update/update', () => ({ update }));
const { main } = await import('./main');

/** Said to be there, and it is not: no test opens a window in front of somebody. */
const EDGE = path.join('C:\\nowhere', 'Microsoft/Edge/Application/msedge.exe');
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
    expect(options?.modsFolder).toMatch(/mods$/u);
  });

  it('up starts nothing on a computer Gripterm was not made for, and says so', async () => {
    whyNotHere.mockReturnValueOnce('Gripterm runs on Windows and macOS.');
    expect(await run(['up'])).toMatchObject({ code: 1, said: 'Gripterm runs on Windows and macOS.', options: undefined });
  });

  it('a folder is chosen in the window of Windows', async () => {
    expect((await run(['up'])).options?.folders).toBeInstanceOf(FolderWindow);
  });

  it('without a console nothing is said into it: what the person has to know comes as a message, and is read before the program ends', async () => {
    const said: string[] = [];
    let read = (): void => undefined;
    showMessage.mockReturnValue(new Promise((resolve) => { read = resolve; }));
    up.mockImplementation(async ({ say }) => { say('The list could not be read.'); return await Promise.resolve(3); });
    let code: number | null = null;
    const over = main(['up', '--no-console'], { env: ENV, say: (line) => { said.push(line); }, exists: () => true }).then((answer) => { code = answer; });
    await vi.waitFor(() => { expect(showMessage).toHaveBeenCalled(); }, 40_000);
    expect(showMessage.mock.calls).toStrictEqual([['The list could not be read.', expect.objectContaining(ENV)]]);
    expect([said, code]).toStrictEqual([[], null]);
    read();
    await over;
    expect(code).toBe(3);
  });

  it('without a console it takes the environment as it is: Windows finds a name there whatever its case is, and in a copy nobody does', async () => {
    up.mockResolvedValue(0);
    expect(await main(['up', '--no-console'], { env: ENV, say: () => undefined, exists: () => true })).toBe(0);
    expect(up.mock.lastCall?.[0].env).toBe(ENV);
  });

  it('without a console and without a browser the reason comes as a message too', async () => {
    showMessage.mockResolvedValue();
    expect(await run(['up', '--no-console'], {})).toMatchObject({ code: 1, said: '' });
    expect(showMessage.mock.lastCall?.[0]).toContain('Gripterm needs Microsoft Edge or Google Chrome');
  });

  it('without a console a fall at the very start is a message, and not a click that did nothing', async () => {
    showMessage.mockResolvedValue();
    up.mockRejectedValue(new Error('The page of Gripterm is not there.'));
    expect(await main(['up', '--no-console'], { env: ENV, say: () => undefined, exists: () => true })).toBe(1);
    expect(showMessage.mock.calls.map(([words]) => words)).toStrictEqual(['The page of Gripterm is not there.']);
  });

  it('shortcut puts this copy on the desktop, and terminals start where the person was', async () => {
    shortcut.mockResolvedValue(4);
    expect((await run(['shortcut'], { ...ENV, INIT_CWD: 'C:\\work' })).code).toBe(4);
    expect(shortcut.mock.lastCall?.[0]).toMatchObject({ folder: 'C:\\work', program: import.meta.dirname });
    expect(up).not.toHaveBeenCalled();
  });

  it('the window is drawn by the browser that was found', async () => {
    const { options } = await run(['up'], { ...ENV, GRIPTERM_WINDOW_ARGS: ' --one  --two ' });
    const data = mkdtempSync(path.join(tmpdir(), 'gripterm-window-'));
    const end = await new Promise((resolve) => { options?.openWindow('http://127.0.0.1:1/', data).onEnd(resolve); });
    expect(end).toBeNull();
    rmSync(data, { recursive: true, force: true });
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
    expect(update.mock.lastCall?.[0]).toMatchObject({ wanted, version: '0.0.0', folder: import.meta.dirname, data: path.resolve('C:\\data') });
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

  it.each([[['--help'], 0], [[], 2], [['down'], 2], [['up', 'more'], 2], [['up', '--no-console', 'more'], 2], [['shortcut', 'more'], 2], [['--version', 'more'], 2], [['update', '0.1.0', 'more'], 2]])('%j shows how to use it', async (args, code) => {
    const shown = await run(args);
    expect(shown.code).toBe(code);
    expect(shown.said).toMatch(/gripterm up .*gripterm shortcut .*gripterm update /su);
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
