import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileNamed } from './named-files';
import { Reach } from './reach';
import { ON_WINDOWS } from '../testing/this-system';

/** Elsewhere that stroke may stand in the middle of a name. */
const AS_WINDOWS_WRITES = (way: string): string => (ON_WINDOWS ? way.replaceAll('/', '\\') : way);

let root = '';
const at = (way: string): string => path.join(root, way);
beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-named-')));
  for (const [place, file] of ['shop/docs/plan.md', 'shop/README.md', 'api/src/cart.ts', 'api/README.md', 'web/README.md', 'web/src/page.ts', 'api/b/only.ts', 'home/notes.md', 'papers/begin-bold-wolf.md', 'papers/finish-bold-wolf.md', 'papers/other.md', 'loose.md', 'src/page.ts'].entries()) {
    mkdirSync(path.dirname(at(file)), { recursive: true });
    writeFileSync(at(file), '');
    const then = new Date(1_800_000_000_000 - place * 1000);
    utimesSync(at(file), then, then);
  }
});
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

const named = async (words: string, over: Partial<Parameters<typeof fileNamed>[1]> = {}): Promise<string | null> => {
  const file = await fileNamed(words, { folder: at('shop'), others: [at('api'), at('web')], beside: null, home: at('home'), reach: new Reach(() => []), papers: async () => await Promise.resolve(at('papers')), ...over });
  return file === null ? null : path.relative(root, file).replaceAll('\\', '/');
};

describe('which file somebody means', () => {
  it('a whole path, one from the home, one from the folder', async () => {
    expect(await Promise.all([at('api/README.md'), '~/notes.md', 'docs/plan.md', AS_WINDOWS_WRITES('docs/plan.md')].map(async (words) => await named(words)))).toStrictEqual(['api/README.md', 'home/notes.md', 'shop/docs/plan.md', 'shop/docs/plan.md']);
  });

  it.runIf(ON_WINDOWS)('a drive as the shell of git writes it', async () => {
    expect(await named(at('api/README.md').replace(/^([A-Z]):/u, (_, drive: string) => `/${drive.toLowerCase()}`).replaceAll('\\', '/'))).toBe('api/README.md');
  });

  it('one that is not in the folder may be in another one, when it is there alone', async () => {
    expect([await named('src/cart.ts'), await named('README.md'), await named('README.md', { folder: at('home') })]).toStrictEqual(['api/src/cart.ts', 'shop/README.md', null]);
    expect(await named('README.md', { folder: at('home'), others: [at('api'), at('API')] })).toBe('api/README.md');
  });

  it('one that begins with the name of another project lies beside this one. A name alone says nothing of that, and what is in the projects counts first', async () => {
    const beside = async (...all: readonly string[]): Promise<unknown> => await Promise.all(all.map(async (words) => await named(words, { others: [], beside: root })));
    expect(await beside('api/src/cart.ts', AS_WINDOWS_WRITES('api/src/cart.ts'), 'b/api/src/cart.ts', 'src/page.ts')).toStrictEqual(['api/src/cart.ts', 'api/src/cart.ts', 'api/src/cart.ts', 'src/page.ts']);
    expect(await beside('loose.md', './loose.md', 'b/loose.md', 'api/nowhere.ts', 'api/src')).toStrictEqual([null, null, null, null, null]);
    expect(await named('src/page.ts', { beside: root })).toBe('web/src/page.ts');
  });

  it('git writes a letter before the path when it compares', async () => {
    expect([await named('b/src/cart.ts'), await named('b/only.ts')]).toStrictEqual(['api/src/cart.ts', 'api/b/only.ts']);
  });

  it('of the texts of an agent only the end may be known: the last one with that end is meant', async () => {
    expect([await named('\u2026bold-wolf.md'), await named('~\\App\u2026\\begin-bold-wolf.md'), await named('\u2026other.md')]).toStrictEqual(['papers/begin-bold-wolf.md', 'papers/begin-bold-wolf.md', 'papers/other.md']);
    expect([await named('\u2026lonely.md'), await named('docs/\u2026'), await named('\u2026wolf.md', { papers: async () => await Promise.resolve(null) }), await named('\u2026wolf.md', { papers: async () => await Promise.resolve('\\\\server\\papers') }), await named('\u2026wolf.md', { papers: async () => await Promise.resolve(at('nowhere')) })]).toStrictEqual([null, null, null, null, null]);
  });

  it('nobody, when it is not there, when it is a folder, and when nobody may look', async () => {
    expect([await named('and/or'), await named('docs'), await named('\\\\server\\share\\a.ts'), await named(at('docs/con'))]).toStrictEqual([null, null, null, null]);
  });
});
