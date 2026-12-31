import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askMac } from './ask-mac';
import { Elsewhere, starter } from './elsewhere';

vi.mock('./ask-mac');

let home = '';
let started: unknown[] = [];
beforeEach(() => { home = mkdtempSync(path.join(tmpdir(), 'gripterm-elsewhere-')).replaceAll('\\', '/').replace(/^[A-Z]:/iu, ''); started = []; });
afterEach(() => { rmSync(home, { recursive: true, force: true }); });

function put(file: string): string {
  const full = path.posix.join(home, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, '');
  return full;
}
const open = async (what: 'browser' | 'editor' | 'folder', file: string, line: number | null = null, env = {}): Promise<unknown> => {
  const elsewhere = new Elsewhere({ PATH: `${home}/bin:not whole`, HOME: home, ...env }, async (...how) => { started.push(how); return await Promise.resolve(null); });
  return await elsewhere.open({ what, path: file, line });
};

describe('something is opened in another program', () => {
  it('a page of the web in the browser of the person, and nothing else that looks like one', async () => {
    expect([await open('browser', 'https://example.com/a?b=1'), started]).toStrictEqual([{}, [['/usr/bin/open', ['https://example.com/a?b=1']]]]);
    for (const no of ['file:///etc/hosts', 'https://example.com/a b', '-a Terminal']) expect(await open('browser', no)).toStrictEqual({ refused: 'This is no address of a web page.' });
    expect(started).toHaveLength(1);
  });

  it('a page goes to the browser of the person and not to our window, where both are the same program', async () => {
    vi.mocked(askMac).mockResolvedValueOnce('/Applications/Google Chrome.app').mockResolvedValueOnce('/Applications/Firefox.app');
    await open('browser', 'https://example.com/a');
    await open('browser', 'https://example.com/b');
    expect(started).toStrictEqual([['/usr/bin/open', ['-n', '-a', '/Applications/Google Chrome.app', '--args', 'https://example.com/a']], ['/usr/bin/open', ['https://example.com/b']]]);
  });

  it('a file is shown in its folder and not opened', async () => {
    await open('folder', '/work/run.command');
    expect(started).toStrictEqual([['/usr/bin/open', ['-R', '/work/run.command']]]);
  });

  it('a file in the editor of the person, at its line: the one they would get by its name, or one that is only installed', async () => {
    const inside = put('Applications/Cursor.app/Contents/Resources/app/bin/cursor');
    await open('editor', '/work/a.ts', 12);
    const typed = put('bin/codium');
    await open('editor', '/work/a.ts');
    expect(started).toStrictEqual([[inside, ['--goto', '/work/a.ts:12']], [typed, ['/work/a.ts']]]);
  });

  it('a file in the program of the Mac for texts when there is no such editor. It is never started', async () => {
    await open('editor', '/work/run.command', 3, { PATH: undefined, HOME: undefined });
    expect(started).toStrictEqual([['/usr/bin/open', ['-t', '/work/run.command']]]);
  });

  it('and the person hears it when that did not work', async () => {
    const start = starter({ ...process.env, VSCODE_X: '1' });
    const node = async (script: string): Promise<string | null> => await start(process.execPath, ['-e', script]);
    expect([await node('process.exit(process.env.VSCODE_X === undefined ? 0 : 1)'), await node('process.stderr.write("no such page"); process.exit(1)'), await node('process.exit(1)')]).toStrictEqual([null, 'no such page', 'macOS did not open it.']);
    expect(await new Elsewhere({}, async () => await start(path.join(home, 'nothing'), [])).open({ what: 'folder', path: '/a', line: null })).toMatchObject({ refused: expect.stringContaining('ENOENT') as string });
  });
});
