import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { NotNow } from '@gripterm/core';
import type { Question } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { System } from './system/system';

/** What the system was asked for, one word after the other. */
const askedFor: string[] = [];
const BIN = 'the bin';
const MEETS_AT = randomUUID();
const puts = async (what: string, from: string, to: string): Promise<NotNow | null> => {
  askedFor.push(what);
  mkdirSync(path.dirname(to), { recursive: true });
  renameSync(from, to);
  return await Promise.resolve(null);
};

/**
 * A system nobody has: it calls things in its own way, has its own bin, and is neither Windows
 * nor a Mac. The program has to run on it like on any other. Where it does not, something that
 * belongs to one system stands outside of its folder.
 */
const INVENTED: System = {
  name: 'mac',
  findBrowser: vi.fn(),
  startBrowser: vi.fn(),
  holdsProfile: () => false,
  toFront: vi.fn(),
  dataFolder: (_env, home) => path.join(home, 'invented'),
  takePlace: () => () => undefined,
  // The program of this test runs on a real one, and only that knows how two programs meet.
  meetingPoint: () => (path.sep === '/' ? path.join('/tmp', MEETS_AT) : `\\\\.\\pipe\\${MEETS_AT}`),
  anyCase: false,
  environment: vi.fn(),
  isRealGit: async () => await Promise.resolve(true),
  ownGroup: false,
  leavesWithinMs: 2000,
  oneName: (folder) => folder.replace(/another way to /u, ''),
  endings: () => ['', '.exe'],
  endTree: vi.fn<System['endTree']>().mockResolvedValue([]),
  newKeys: () => ({ from: (text) => text.replace('~', 'an invented key') }),
  consoleBuild: vi.fn(),
  runsTerminals: vi.fn(),
  mayLookAt: (file) => path.isAbsolute(file) && !file.includes('nobody looks here'),
  diskOf: () => null,
  isWhole: (folder) => path.isAbsolute(folder),
  asWritten: (words) => words,
  openAlone: 0,
  says: { wrongName: 'This system has no such names.', mayNotOpen: 'This system does not open it.', shortcut: 'does nothing', npm: 'npm', asAdministrator: null, noGit: 'There is no git.' },
  recycle: async (file) => await puts('recycle', file, path.join(path.dirname(file), BIN, path.basename(file))),
  moveTo: async (from, to) => await puts('move', from, to),
  showMessage: vi.fn(),
  folders: vi.fn(),
  elsewhere: vi.fn(),
  tortoises: vi.fn(),
  shortcut: vi.fn(),
};
vi.mock('./system/here', () => ({ here: INVENTED, whyNotHere: () => null }));
/** Whoever reaches past the border falls over this. */
vi.mock('./system/windows', () => { throw new Error('This is another system.'); });
vi.mock('./system/mac', () => { throw new Error('This is another system.'); });
const started = await import('./testing/started');

beforeEach(started.begin);
afterEach(started.finish);

it('the whole program runs on a system that nobody has thought of, and asks nobody but that', async () => {
  void started.start({ env: { ...process.env, GRIPTERM_HOME: undefined } });
  const { page, terminal } = await started.withOneTerminal();
  page.write({ kind: 'command', id: 'typed', deed: { kind: 'type', terminal, text: '~' } });
  await started.until(() => (page.screen().includes('got an invented key') ? true : undefined), 'the key as this system gives it');
  const at = (name: string): string => path.join(started.home, name);
  expect(existsSync(at('invented/log.txt'))).toBe(true);

  for (const name of ['a.txt', 'b.txt']) writeFileSync(at(name), name);
  const told = async (question: Question): Promise<unknown> => { const { refused, told: answer } = await page.question(question); return refused ?? answer; };
  expect(await told({ kind: 'make', folder: started.home, name: 'nobody looks here', what: 'file' })).toBe('This system has no such names.');
  expect(await told({ kind: 'rename', path: at('a.txt'), name: 'con' })).toMatchObject({ path: at('con') });
  expect(await told({ kind: 'recycle', path: at('b.txt') })).toMatchObject({ kind: 'recycle' });
  expect([readFileSync(at('con'), 'utf8'), readFileSync(at(`${BIN}/b.txt`), 'utf8'), askedFor]).toStrictEqual(['a.txt', 'b.txt', ['move', 'recycle']]);
});
