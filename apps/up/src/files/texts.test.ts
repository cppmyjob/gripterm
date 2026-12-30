import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Draft } from '@gripterm/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Drafts } from '../storage/drafts';
import { Reach } from './reach';
import { texts } from './texts';

const PNG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
const LETTERS = { name: 'utf-8', marked: false } as const;
let root = '';
const at = (way: string): string => path.join(root, way);
const put = (way: string, content: Buffer | string): void => {
  mkdirSync(path.dirname(at(way)), { recursive: true });
  writeFileSync(at(way), content);
};
let knows: ReturnType<typeof texts>;
/** The program as it is after a start. */
const asked = (): typeof knows => texts({ reach: new Reach(() => [at('notes')]), home: at('home'), locale: 'en-US', drafts: new Drafts(at('data'), () => undefined) });
beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-texts-')));
  mkdirSync(at('shop/.git'), { recursive: true });
  put('shop/docs/my picture.png', PNG);
  put('shop/img/a.png', PNG);
  put('shop/docs/only a name.png', 'no picture at all');
  put('notes/img/b.png', PNG);
  knows = asked();
});
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

describe('one file', () => {
  it('is read and saved', async () => {
    put('shop/a.md', '- [ ] one\r\n');
    const read = await knows.file({ path: at('shop/a.md'), known: null, letters: null });
    if ('refused' in read || read.file === null) throw new Error('not read');
    expect(await knows.save({ path: at('shop/a.md'), text: '- [x] one\n', stamp: read.file.stamp, letters: read.file.letters })).toMatchObject({ now: null });
    expect(readFileSync(at('shop/a.md'), 'utf8')).toBe('- [x] one\r\n');
  });

  it('in a place nobody looks at is refused, whatever is asked', async () => {
    const far = '\\\\server\\share\\a.md';
    const refused = { refused: 'Gripterm does not look there.' };
    expect([await knows.file({ path: far, known: null, letters: null }), await knows.save({ path: far, text: '', stamp: null, letters: LETTERS }), await knows.picture({ document: far, address: 'a.png' })]).toStrictEqual([refused, refused, refused]);
  });
});

describe('what somebody has written and not saved', () => {
  const draft = (over: Partial<Draft> = {}): Draft => ({ path: at('shop/draft.ts'), text: 'mine', stamp: null, letters: LETTERS, ...over });
  const paths = async (): Promise<unknown> => await knows.drafts({}).then((told) => ('drafts' in told ? told.drafts.map(({ text }) => text) : told));

  it('is there for a page that is loaded again, and after a start of the program too, until it is taken back', async () => {
    await knows.draft({ path: draft().path, draft: draft() });
    await knows.draft({ path: draft().path.toUpperCase(), draft: draft({ text: 'mine, longer' }) });
    expect([await paths(), await asked().drafts({})]).toStrictEqual([['mine, longer'], { drafts: [draft({ text: 'mine, longer' })] }]);
    await knows.draft({ path: draft().path, draft: null });
    expect(await paths()).toStrictEqual([]);
  });

  it('is forgotten when it is saved, and what was written after that is not', async () => {
    await knows.draft({ path: draft().path, draft: draft() });
    await knows.save(draft());
    expect(await paths()).toStrictEqual([]);
    await knows.draft({ path: draft().path, draft: draft({ text: 'more' }) });
    await knows.save(draft({ text: 'something else' }));
    expect(await paths()).toStrictEqual(['more']);
  });
});

describe('a picture in a document', () => {
  const found = async (document: string, address: string): Promise<boolean> => 'picture' in await knows.picture({ document: at(document), address });

  it('lies beside it, or is named from the root of its project', async () => {
    expect([await found('shop/docs/a.md', 'my%20picture.png'), await found('shop/docs/a.md', '../img/a.png?raw=1#top'), await found('shop/docs/a.md', 'img/a.png'), await found('shop/docs/a.md', '/img/a.png')]).toStrictEqual([true, true, true, true]);
    expect([await found('notes/deep/a.md', '/img/b.png'), await found('other/a.md', '/img/b.png')]).toStrictEqual([true, false]);
  });

  it.each([
    ['from the web', 'https://example.com/a.png'], ['from another computer', '//server/share/a.png'], ['by a drive', 'C:/a.png'], ['by a program', 'file:///C:/a.png'], ['one that is not there', 'none.png'],
    ['something that is only called a picture', 'only a name.png'], ['nothing', '#top'], ['with an address nobody can read', '%E0%A4%A'],
  ])('is not taken %s', async (_where, address) => {
    expect(await knows.picture({ document: at('shop/docs/a.md'), address })).toStrictEqual({ refused: 'There is no such picture beside this document.' });
  });
});
