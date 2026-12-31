import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { moveTo } from './move';
import { ON_WINDOWS } from '../../testing/this-system';

const ENV = process.env as Record<string, string>;
let root = '';
const at = (...ways: readonly string[]): string => path.join(root, ...ways);
beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'gripterm-move-'));
  for (const folder of ['one', 'two', 'case']) mkdirSync(at(folder));
  for (const file of ['a.txt', 'taken.txt', 'two/x', '\u0444\u0430\u0439\u043B.txt', 'held.txt', 'small.txt']) writeFileSync(at(file), file);
});
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

describe.runIf(ON_WINDOWS)('another name', () => {
  it.each([
    ['a file to one that is taken', 'a.txt', 'taken.txt'], ['a folder to one a file has', 'one', 'taken.txt'], ['a folder to one another folder has', 'one', 'two'],
  ])('nobody is written over: %s', async (_what, from, to) => {
    expect(await moveTo(at(from), at(to), ENV)).toStrictEqual({ refused: 'This name is taken.' });
    expect([existsSync(at(from)), readFileSync(at('taken.txt'), 'utf8'), existsSync(at('two/x'))]).toStrictEqual([true, 'taken.txt', true]);
  });

  it('is given, also when only its large letters differ, and whatever it is written in', async () => {
    const done = await Promise.all([[at('\u0444\u0430\u0439\u043B.txt'), at('\u043F\u043B\u0430\u043D \u2116 2.txt')], [at('small.txt'), at('SMALL.txt')], [at('case'), at('Case')]].map(async ([from = '', to = '']) => await moveTo(from, to, ENV)));
    expect(done).toStrictEqual([null, null, null]);
    expect(readdirSync(root)).toStrictEqual(expect.arrayContaining(['\u043F\u043B\u0430\u043D \u2116 2.txt', 'SMALL.txt', 'Case']));
  });

  it('a path longer than usual is no reason to refuse', async () => {
    const deep = at(...Array.from({ length: 12 }, () => 'a-rather-long-name-of-a-folder'));
    mkdirSync(deep, { recursive: true });
    writeFileSync(path.join(deep, 'a.txt'), 'deep');
    expect(await moveTo(path.join(deep, 'a.txt'), path.join(deep, 'b.txt'), ENV)).toBeNull();
    expect(readFileSync(path.join(deep, 'b.txt'), 'utf8')).toBe('deep');
  });

  it('why not is said in words', async () => {
    const holder = await open(at('held.txt'), 0x10000002);
    expect(await moveTo(at('held.txt'), at('free.txt'), ENV)).toStrictEqual({ refused: 'Another program holds it. Try again in a moment.' });
    await holder.close();
    expect(await moveTo(at('nowhere.txt'), at('free.txt'), ENV)).toStrictEqual({ refused: 'It is not there any more.' });
    const names = ['a?.txt', `${'x'.repeat(260)}.txt`];
    expect(await Promise.all(names.map(async (name) => await moveTo(at('a.txt'), at(name), ENV)))).toStrictEqual(names.map(() => ({ refused: 'This name is too long for Windows, or has a sign in it that no name can have.' })));
  });
});
