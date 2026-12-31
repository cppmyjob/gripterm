import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { tellAll } from './keep';
import { ownEnvironment } from './own-environment';

vi.mock('node:child_process');
vi.mock('./keep');
// Whoever waits for an answer that never comes is not to wait for a minute.
vi.setConfig({ testTimeout: 20_000 });
const CLICKED = { HOME: '/me', PATH: '/usr/bin:/bin', SHELL: '/bin/fish' };
const USUAL = { LANG: 'en_US.UTF-8', ...CLICKED, PATH: '/opt/homebrew/bin:/usr/local/bin:/me/.local/bin:/usr/bin:/bin' };

/** A shell that says this when it is asked. Whether it ends is up to the test. */
let shell = Object.assign(new EventEmitter(), { stdout: new PassThrough(), pid: 77 });
function says(words: (mark: string) => readonly string[]): void {
  vi.mocked(spawn).mockImplementation((_file, _args, { env = {} }) => {
    void (async (): Promise<void> => { for (const piece of words(env.GRIPTERM_MARK ?? '')) { await Promise.resolve(); shell.stdout.write(piece); } })();
    return shell as unknown as ReturnType<typeof spawn>;
  });
}
/** The one of this test does what it is told to, as every shell would. */
async function runs(): Promise<void> {
  const real = await vi.importActual<{ readonly spawn: typeof spawn }>('node:child_process');
  vi.mocked(spawn).mockImplementation((_file, [, words = ''], options) => {
    const [, script = ''] = /^"\$GRIPTERM_NODE" -e "([^"$`]+)"$/u.exec(words) ?? [];
    return real.spawn(process.execPath, ['-e', script], { ...options, cwd: undefined, env: { ...options.env, SystemRoot: process.env.SystemRoot, MY_KEY: 'x' } });
  });
}
beforeEach(() => { shell = Object.assign(new EventEmitter(), { stdout: new PassThrough(), pid: 77 }); });
afterEach(() => { vi.resetAllMocks(); vi.useRealTimers(); });

it('a program that was clicked asks the shell of the person what they have there, whatever that prints beside it', async () => {
  says((mark) => [`Welcome!\n${mark}${JSON.stringify({ PATH: '/me/bin:/usr/bin', MY_KEY: 'x', PWD: '/', TERM: 'dumb', ZSH_TMUX_AUTOSTART: 'false' }).slice(0, 30)}`, `${JSON.stringify({ PATH: '/me/bin:/usr/bin', MY_KEY: 'x', PWD: '/', TERM: 'dumb', ZSH_TMUX_AUTOSTART: 'false' }).slice(30)}${mark.slice(0, 5)}`, `${mark.slice(5)}\nbye`]);
  expect(await ownEnvironment(CLICKED)).toStrictEqual({ LANG: 'en_US.UTF-8', HOME: '/me', SHELL: '/bin/fish', PATH: '/me/bin:/usr/bin', MY_KEY: 'x' });
  expect(vi.mocked(spawn).mock.lastCall).toMatchObject(['/bin/fish', ['-ilc', expect.stringContaining('GRIPTERM_NODE')], { cwd: '/me', detached: true, stdio: ['ignore', 'pipe', 'ignore'], env: { GRIPTERM_NODE: process.execPath, DISABLE_AUTO_UPDATE: 'true' } }]);
});

it('what the shell is told to say can be read, whatever stands there', async () => {
  await runs();
  expect(await ownEnvironment(CLICKED)).toMatchObject({ ...CLICKED, MY_KEY: 'x' });
  expect(Object.keys(await ownEnvironment(CLICKED)).filter((name) => name.startsWith('GRIPTERM'))).toStrictEqual([]);
});

it('when that says nothing, or nothing one can read, it looks where agents usually are', async () => {
  says((mark) => [`${mark}{broken${mark}`]);
  expect(await ownEnvironment({ ...CLICKED, LANG: 'de_DE.UTF-8' })).toStrictEqual({ ...USUAL, LANG: 'de_DE.UTF-8' });
  says(() => []);
  const answer = ownEnvironment({});
  shell.emit('error', new Error('ENOENT'));
  expect(await answer).toStrictEqual({ LANG: 'en_US.UTF-8', PATH: '/opt/homebrew/bin:/usr/local/bin:' });
  expect(vi.mocked(spawn).mock.lastCall).toMatchObject(['/bin/zsh', expect.anything(), { cwd: '/' }]);
});

it('one that hangs is ended with all it has started', async () => {
  vi.useFakeTimers();
  says(() => ['Do you want to update? [Y/n]']);
  const answer = ownEnvironment(CLICKED);
  await vi.advanceTimersByTimeAsync(9999);
  expect(tellAll).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect([await answer, vi.mocked(tellAll).mock.calls]).toStrictEqual([USUAL, [[[-77], 'SIGKILL']]]);
});
