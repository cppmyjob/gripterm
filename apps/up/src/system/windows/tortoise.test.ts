import { describe, expect, it, vi } from 'vitest';
import { Tortoises, registryOf } from './tortoise';
import { PATIENT } from '../../testing/patience';
import { ON_WINDOWS } from '../../testing/this-system';

vi.setConfig(PATIENT);

const ENV = process.env as Record<string, string>;
const SOON = { timeout: 50_000 };
const HERE: Readonly<Record<string, string>> = { 'HKLM\\SOFTWARE\\TortoiseGit ProcPath': 'C:\\Program Files\\TortoiseGit\\bin\\TortoiseGitProc.exe' };

function withPlaces(places: Readonly<Record<string, string>>, why: string | null = null): { readonly tortoises: Tortoises; readonly asked: string[]; readonly started: unknown[] } {
  const [asked, started]: [string[], unknown[]] = [[], []];
  const read = async ([key, name]: readonly [string, string]): Promise<string | null> => { asked.push(key); return await Promise.resolve(places[`${key} ${name}`] ?? null); };
  return { asked, started, tortoises: new Tortoises(ENV, read, async (...all) => { started.push(all); return await Promise.resolve(why); }) };
}

describe.runIf(ON_WINDOWS)('TortoiseGit and TortoiseSVN', () => {
  it('are there or not, and Windows is asked once', async () => {
    const { tortoises, asked } = withPlaces(HERE);
    expect([await tortoises.nameFor('git'), await tortoises.nameFor('svn'), await tortoises.nameFor('git')]).toStrictEqual(['TortoiseGit', null, 'TortoiseGit']);
    expect(asked).toStrictEqual(['HKLM\\SOFTWARE\\TortoiseGit', 'HKLM\\SOFTWARE\\TortoiseSVN']);
  });

  it('Windows may be too busy to answer, so it is asked again after a minute for what it did not have', async () => {
    vi.useFakeTimers();
    const places: Record<string, string> = {};
    const { tortoises, asked } = withPlaces(places);
    const names = async (): Promise<readonly (string | null)[]> => await Promise.all([tortoises.nameFor('git'), tortoises.nameFor('git')]);
    expect(await names()).toStrictEqual([null, null]);
    Object.assign(places, HERE);
    await vi.advanceTimersByTimeAsync(59_000);
    expect([await names(), asked.length]).toStrictEqual([[null, null], 1]);
    await vi.advanceTimersByTimeAsync(1000);
    expect([await names(), asked.length]).toStrictEqual([['TortoiseGit', 'TortoiseGit'], 2]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect([await names(), asked.length]).toStrictEqual([['TortoiseGit', 'TortoiseGit'], 2]);
    vi.useRealTimers();
  });

  it('show the log of a repository, or what has changed in a folder of Subversion, also in one with a space', async () => {
    const svn = 'C:\\Program Files\\TortoiseSVN\\bin\\TortoiseProc.exe';
    const { tortoises, started } = withPlaces({ ...HERE, 'HKLM\\SOFTWARE\\TortoiseSVN ProcPath': svn });
    expect([await tortoises.open('git', 'C:\\my shop'), await tortoises.open('svn', 'C:\\old')]).toStrictEqual([{}, {}]);
    expect(started).toStrictEqual([[Object.values(HERE)[0], ['/command:log', '/path:"C:\\my shop"'], true], [svn, ['/command:repostatus', '/path:"C:\\old"'], true]]);
    expect(await withPlaces(HERE, 'It is broken.').tortoises.open('git', 'C:\\shop')).toStrictEqual({ refused: 'It is broken.' });
    expect(await withPlaces({}).tortoises.open('svn', 'C:\\old')).toStrictEqual({ refused: 'TortoiseSVN is not on this computer.' });
  });

  it('a program that logs in comes with TortoiseGit, or the person has chosen another one', async () => {
    const asks = 'C:\\Program Files\\TortoiseGit\\bin\\SshAskPass.exe';
    expect(await withPlaces({}).tortoises.login()).toBeNull();
    expect(await withPlaces(HERE).tortoises.login()).toStrictEqual({ program: 'C:\\Program Files\\TortoiseGit\\bin\\TortoiseGitPlink.exe', asks });
    expect(await withPlaces({ ...HERE, 'HKCU\\Software\\TortoiseGit SSH': 'C:\\Windows\\ssh.exe' }).tortoises.login()).toStrictEqual({ program: 'C:\\Windows\\ssh.exe', asks });
  });
});

it.runIf(ON_WINDOWS)('what Windows has written down is read as it stands there, and what it does not have is nothing', async () => {
  const read = registryOf(ENV);
  // A busy computer may not answer in time, and then it is asked again.
  await expect.poll(async () => await read(['HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion', 'ProductName']), SOON).toMatch(/^Windows \S.*\S$/u);
  expect(await read(['HKLM\\SOFTWARE\\Gripterm that nobody has', 'ProcPath'])).toBeNull();
  // The name of a keyboard every Windows has, with a sign that is not on the first one.
  await expect.poll(async () => await read(['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Keyboard Layouts\\00090c00', 'Layout Text']), SOON).toBe('N\u2019Ko');
});
