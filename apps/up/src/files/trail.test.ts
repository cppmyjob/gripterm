import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Reach } from './reach';
import { Trail, type Where } from './trail';

let root = '';
let trail = new Trail();
const at = (way: string): string => path.join(root, way);
const put = (...ways: readonly string[]): void => {
  for (const way of ways) {
    mkdirSync(path.dirname(at(way)), { recursive: true });
    writeFileSync(at(way), '');
  }
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-trail-')));
  trail = new Trail();
  for (const project of ['shop', 'api', 'web', 'home']) mkdirSync(at(`${project}/.git`), { recursive: true });
  put('shop/a.ts', 'api/b.ts', 'web/c.ts', 'notes/plan.md', 'home/.settings');
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(root, { recursive: true, force: true });
});

const where = (over: Partial<Where> = {}): (() => Promise<Where>) => async () => await Promise.resolve({
  folder: at('shop'), others: [], beside: null, chosen: [at('shop')], home: at('home'), temp: at('nowhere'), reach: new Reach(() => []), papers: async () => await Promise.resolve(null), isItsOwn: () => false, copies: null, ...over,
});
const short = (files: readonly string[]): readonly string[] => files.map((file) => path.relative(root, file).replaceAll('\\', '/'));
const files = (): readonly string[] => short(trail.files.map(({ path: file }) => file));
const known = (): readonly (readonly string[])[] => [files(), short(trail.projects)];

describe('what an agent has named', () => {
  it('files and the projects they lie in, the last one first. The project of the terminal is no news', async () => {
    expect(await trail.hear(['a.ts', at('api/b.ts'), 'and/or', at('web/c.ts'), at('notes/plan.md')], where())).toBe(true);
    expect(known()).toStrictEqual([['notes/plan.md', 'web/c.ts', 'api/b.ts', 'shop/a.ts'], ['web', 'api']]);
  });

  it('what is still on the screen is not named again, and what comes back is', async () => {
    await trail.hear([at('api/b.ts'), at('web/c.ts')], where());
    expect(await trail.hear([at('web/c.ts'), at('api/b.ts'), 'a.ts'], where())).toBe(true);
    expect(known()).toStrictEqual([['shop/a.ts', 'web/c.ts', 'api/b.ts'], ['web', 'api']]);
    await trail.hear(['a.ts'], where());
    expect(await trail.hear(['a.ts', at('api/b.ts')], where())).toBe(false);
    expect(known()).toStrictEqual([['api/b.ts', 'shop/a.ts', 'web/c.ts'], ['api', 'web']]);
  });

  it('a file that is made after it was named is found a little later', async () => {
    expect(await trail.hear(['new.ts'], where())).toBe(false);
    put('shop/new.ts');
    expect(await trail.hear(['new.ts'], where())).toBe(false);
    vi.setSystemTime(Date.now() + 5000);
    expect(await trail.hear(['new.ts'], where())).toBe(true);
    expect(known()[0]).toStrictEqual(['shop/new.ts']);
  });

  it('nobody waits for it for ever', async () => {
    await trail.hear(['new.ts'], where());
    for (const after of [60_000, 61_000]) {
      vi.setSystemTime(Date.now() + after);
      await trail.hear([], where());
    }
    put('shop/new.ts');
    vi.setSystemTime(Date.now() + 5000);
    expect(await trail.hear([], where())).toBe(false);
  });

  it('there is an end to how many are remembered', async () => {
    const many = Array.from({ length: 405 }, (_, number) => `many/${number}.ts`);
    put(...many.map((way) => `shop/${way}`));
    await trail.hear(many, where());
    expect([files().length, files()[0], files().at(-1)]).toStrictEqual([400, 'shop/many/404.ts', 'shop/many/5.ts']);
  });
});

it('knows in which repository git can tell of a file whether somebody has written into it. Of a plan it cannot, that may lie in a folder git leaves out', async () => {
  mkdirSync(at('old/.svn'), { recursive: true });
  put('old/e.vb', 'shop/plans/next.md');
  await trail.hear(['a.ts', at('notes/plan.md'), at('old/e.vb'), '~/.settings', 'plans/next.md'], where({ papers: async () => await Promise.resolve(at('shop/plans')) }));
  expect(trail.files.map(({ path: file, keeper }) => [...short([file]), keeper === null ? null : path.basename(keeper)])).toStrictEqual([
    ['shop/plans/next.md', null], ['home/.settings', null], ['old/e.vb', null], ['notes/plan.md', null], ['shop/a.ts', 'shop'],
  ]);
});

describe('what is no place of work', () => {
  it('the home of the person, although git may keep it: everything they have lies in there', async () => {
    mkdirSync(at('home/projects/tool/.git'), { recursive: true });
    put('home/projects/tool/d.ts');
    await trail.hear(['~/.settings', '~/projects/tool/d.ts'], where());
    expect(known()).toStrictEqual([['home/projects/tool/d.ts', 'home/.settings'], ['home/projects/tool']]);
  });

  it('temporary files and their folders, unless the person has chosen one there', async () => {
    await trail.hear([at('api/b.ts'), 'a.ts'], where({ temp: root }));
    expect(known()).toStrictEqual([['shop/a.ts'], []]);
  });

  it('what the agent keeps for itself, also when the terminal was opened in a folder around it', async () => {
    await trail.hear([at('notes/plan.md'), 'a.ts'], where({ isItsOwn: (file) => file.startsWith(at('notes')), chosen: [root] }));
    expect(files()).toStrictEqual(['shop/a.ts']);
  });

  it('a copy an agent has made for itself: it counts as the repository it lies in', async () => {
    mkdirSync(at('api/.agent/copies/one'), { recursive: true });
    writeFileSync(at('api/.agent/copies/one/.git'), 'gitdir: elsewhere');
    put('api/.agent/copies/one/src/b.ts', 'copies/two/.git/x', 'copies/two/d.ts');
    await trail.hear([at('api/.agent/copies/one/src/b.ts'), at('copies/two/d.ts')], where({ copies: '.agent/copies' }));
    expect(known()).toStrictEqual([['copies/two/d.ts', 'api/.agent/copies/one/src/b.ts'], ['copies/two', 'api']]);
    // Git has to be asked in the copy itself what is changed there.
    expect([trail.files.map(({ keeper }) => keeper), trail.copies]).toStrictEqual([[at('copies/two'), at('api/.agent/copies/one')], [at('api/.agent/copies/one')]]);
  });
});

it('one that goes wrong does not hold up the next one', async () => {
  await expect(trail.hear(['a.ts'], async () => await Promise.reject(new Error('no')))).rejects.toThrow('no');
  expect(await trail.hear(['a.ts', at('api/b.ts')], where())).toBe(true);
});
