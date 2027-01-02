import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ask } from '../../programs/ask';
import { askMac } from './ask-mac';
import { FolderWindow } from './folder-window';
import { showMessage } from './message';
import { moveTo } from './move';
import { recycle } from './recycle';

vi.mock('../../programs/ask');
beforeEach(() => { vi.mocked(ask).mockReset(); });
const answers = (said: string | null): void => { vi.mocked(ask).mockResolvedValueOnce(said === null ? null : `${said}\n`); };
const given = (): unknown => vi.mocked(ask).mock.lastCall?.[0].env;

describe('the Mac is asked', () => {
  it('in its own scripts. What comes from a person goes in by the environment, where nobody takes it for a command', async () => {
    answers('two\nlines');
    expect(await askMac({ words: "return given('GRIPTERM_X').js;", given: { GRIPTERM_X: '"; evil()' }, env: { HOME: '/me' } })).toBe('two\nlines');
    const [{ file, args, env } = { file: '', args: [], env: {} }, longest] = vi.mocked(ask).mock.lastCall ?? [];
    expect([file, args.slice(0, 3), env, longest]).toStrictEqual(['/usr/bin/osascript', ['-l', 'JavaScript', '-e'], { HOME: '/me', GRIPTERM_X: '"; evil()' }, 0]);
    expect(args.join(' ')).not.toContain('evil');
    answers(null);
    expect(await askMac({ words: '', given: {}, env: {} })).toBeNull();
  });

  it('to say something in a window', async () => {
    answers('');
    await showMessage('Gripterm needs a browser.', {});
    expect(given()).toStrictEqual({ GRIPTERM_SAYS: 'Gripterm needs a browser.' });
  });

  it('for another name, and says why there is none', async () => {
    for (const said of ['done', 'gone', 'taken', '', null]) answers(said);
    const names = { GRIPTERM_FROM: '/a', GRIPTERM_TO: '/b' };
    expect([await moveTo('/a', '/b', {}), given()]).toStrictEqual([null, names]);
    const NO = 'macOS does not let anybody here change this name.';
    for (const refused of ['It is not there any more.', 'This name is taken.', NO, NO]) expect(await moveTo('/a', '/b', {})).toStrictEqual({ refused });
  });
});

describe('the window for folders', () => {
  it('opens at a folder and brings back the one that was chosen, or none', async () => {
    const folders = new FolderWindow({});
    for (const said of ['/work \u4F60', '', null]) answers(said);
    expect([await folders.ask('/near'), given()]).toStrictEqual([{ folder: '/work \u4F60', refused: null }, { GRIPTERM_NEAR: '/near', GRIPTERM_TITLE: 'Folder for the new terminal' }]);
    expect(await folders.ask('/near')).toStrictEqual({ folder: null, refused: null });
    expect((await folders.ask('/near')).refused).toBe('macOS did not open its window for folders. Write the folder here instead.');
  });

  it('says so when a file is to go there, and what else the person can do with that when it does not open', async () => {
    answers(null);
    expect([await new FolderWindow({}).ask('/near', true), given()]).toStrictEqual([{ folder: null, refused: 'macOS did not open its window for folders. Copy it instead.' }, { GRIPTERM_NEAR: '/near', GRIPTERM_TITLE: 'Folder for the file' }]);
  });

  it('is closed when somebody asks again or goes, and that is no failure', async () => {
    const folders = new FolderWindow({});
    vi.mocked(ask).mockImplementation(async (_program, _longest, taken) => await new Promise((resolve) => { taken?.addEventListener('abort', () => { resolve(null); }); }));
    const [first, second] = [folders.ask('/a'), folders.ask('/b')];
    folders.close();
    expect([await first, await second]).toStrictEqual([{ folder: null, refused: null }, { folder: null, refused: null }]);
  });
});

describe('the Trash', () => {
  let home = '';
  beforeEach(() => { home = mkdtempSync(path.join(tmpdir(), 'gripterm-trash-')); });
  afterEach(() => { rmSync(home, { recursive: true, force: true }); });

  it('takes what is there, and what it does not take stays', async () => {
    vi.mocked(ask).mockImplementationOnce(async () => { rmSync(home, { recursive: true }); return await Promise.resolve('done\n'); });
    expect([await recycle(home, {}), given()]).toStrictEqual([null, { GRIPTERM_FILE: home }]);
    expect(await recycle(home, {})).toStrictEqual({ refused: 'It is not there any more.' });
  });

  it('says why it does not take it, when the Mac tells', async () => {
    for (const said of ['The volume has no trash.', 'done', null]) answers(said);
    const NO = 'macOS did not move it to the Trash. It stays where it is.';
    expect([await recycle(home, {}), await recycle(home, {}), await recycle(home, {})]).toStrictEqual([{ refused: 'The volume has no trash. It stays where it is.' }, { refused: NO }, { refused: NO }]);
  });
});
