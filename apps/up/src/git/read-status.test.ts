import { describe, expect, it } from 'vitest';
import { readNameStatus, readStatus } from './read-status';

const OF_A_FILE = 'N... 100644 100644 100644 1111111 2222222';
const status = (...records: readonly string[]): string => records.map((record) => `${record}\0`).join('');

describe('what git says about a folder', () => {
  it('the branch and the last commit, when there are any', () => {
    expect(readStatus(status('# branch.oid 1111111', '# branch.head fix/limit', '# branch.upstream origin/main', '# branch.ab +1 -0'))).toStrictEqual({ branch: 'fix/limit', head: '1111111', changed: [], nested: [] });
    expect(readStatus(status('# branch.oid (initial)', '# branch.head main'))).toMatchObject({ branch: 'main', head: null });
    expect(readStatus(status('# branch.oid 1111111', '# branch.head (detached)'))).toMatchObject({ branch: null, head: '1111111' });
  });

  it.each<[string, string, string]>([
    ['written over', `1 .M ${OF_A_FILE} src/a b.ts`, 'changed src/a b.ts'],
    ['written over and ready to be committed', `1 M. ${OF_A_FILE} a.ts`, 'changed a.ts'],
    ['new', '? a.ts', 'new a.ts'],
    ['new and ready to be committed', `1 A. ${OF_A_FILE} a.ts`, 'added a.ts'],
    ['made ready, and written over after that', `1 AM ${OF_A_FILE} a.ts`, 'changed a.ts'],
    ['announced and not made ready', `1 .A ${OF_A_FILE} a.ts`, 'added a.ts'],
    ['deleted', `1 .D ${OF_A_FILE} a.ts`, 'gone a.ts'],
    ['another kind of file now', `1 .T ${OF_A_FILE} a.ts`, 'changed a.ts'],
    ['under another name', `2 R. ${OF_A_FILE} R100 new name.ts\0old name.ts`, 'moved new name.ts was old name.ts'],
    ['under another name, and written over after that', `2 RM ${OF_A_FILE} R100 new.ts\0old.ts`, 'changed new.ts was old.ts'],
    ['changed on both sides', 'u UU N... 100644 100644 100644 100644 1 2 3 a.ts', 'clash a.ts'],
  ])('a file: %s', (_what, record, file) => {
    expect(readStatus(status('# branch.oid 1', record, '? z.ts')).changed.map(({ mark, way, was }) => `${mark} ${way}${was === null ? '' : ` was ${was}`}`)).toStrictEqual([file, 'new z.ts']);
  });

  it('what a commit has done to its files', () => {
    expect(readNameStatus('D\0three.txt\0M\0src/two.txt\0R087\0one.txt\0uno.txt\0T\0link\0A\0a b.txt\0')).toStrictEqual([
      { way: 'three.txt', mark: 'gone', was: null }, { way: 'src/two.txt', mark: 'changed', was: null }, { way: 'uno.txt', mark: 'moved', was: 'one.txt' }, { way: 'link', mark: 'changed', was: null }, { way: 'a b.txt', mark: 'added', was: null },
    ]);
    expect(readNameStatus('')).toStrictEqual([]);
  });

  it('a repository inside of this one is none of its files', () => {
    expect(readStatus(status('? other one/', '! node_modules/'))).toMatchObject({ changed: [], nested: ['other one'] });
  });
});
