import { afterEach, expect, it, vi } from 'vitest';
import { ask } from '../../programs/ask';
import { ownEnvironment } from './own-environment';

vi.mock('../../programs/ask');
afterEach(() => { vi.mocked(ask).mockReset(); });
const CLICKED = { HOME: '/me', PATH: '/usr/bin:/bin', SHELL: '/bin/fish' };

it('a program that was clicked asks the shell of the person what they have there, whatever that prints beside it', async () => {
  vi.mocked(ask).mockImplementation(async ({ env }) => { const mark = env.GRIPTERM_MARK ?? ''; return await Promise.resolve(`Welcome!\n${mark}${JSON.stringify({ PATH: '/me/bin:/usr/bin', MY_KEY: 'x', PWD: '/', TERM: 'dumb' })}${mark}\nbye`); });
  expect(await ownEnvironment(CLICKED)).toStrictEqual({ LANG: 'en_US.UTF-8', HOME: '/me', SHELL: '/bin/fish', PATH: '/me/bin:/usr/bin', MY_KEY: 'x' });
  const [program, longest] = vi.mocked(ask).mock.lastCall ?? [];
  expect([program?.file, program?.args[0], program?.folder, program?.env.GRIPTERM_NODE, longest]).toStrictEqual(['/bin/fish', '-ilc', '/me', process.execPath, 10_000]);
});

it('when that says nothing, or nothing one can read, it looks where agents usually are', async () => {
  vi.mocked(ask).mockResolvedValueOnce(null).mockImplementationOnce(async ({ env }) => await Promise.resolve(`${env.GRIPTERM_MARK}{broken${env.GRIPTERM_MARK}`));
  const usual = { LANG: 'de_DE.UTF-8', ...CLICKED, PATH: '/opt/homebrew/bin:/usr/local/bin:/me/.local/bin:/usr/bin:/bin' };
  expect(await ownEnvironment({ ...CLICKED, LANG: 'de_DE.UTF-8' })).toStrictEqual(usual);
  expect(await ownEnvironment({})).toStrictEqual({ LANG: 'en_US.UTF-8', PATH: '/opt/homebrew/bin:/usr/local/bin:' });
  expect(vi.mocked(ask).mock.lastCall?.[0]).toMatchObject({ file: '/bin/zsh', folder: '/' });
});
