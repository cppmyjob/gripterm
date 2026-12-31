import { describe, expect, it } from 'vitest';
import { mentionsIn, mentionsOn, placeIn } from './mentions';

/** Every path found, with its line when one is named. */
const found = (text: string): readonly string[] => mentionsIn(text).map(({ path, line }) => (line === null ? path : `${path} @${line}`));

describe('paths in what somebody has written', () => {
  it.each<[string, string, readonly string[]]>([
    ['from the folder of the terminal', '  - Edited src/gift/card.ts (+12 -3)', ['src/gift/card.ts']],
    ['a file beside', '* Write(plan.md)', ['plan.md']],
    ['as Windows writes it', '* Update(src\\cart\\delivery.ts)', ['src\\cart\\delivery.ts']],
    ['whole', 'See C:\\work\\shop\\src\\Thing.ts, please.', ['C:\\work\\shop\\src\\Thing.ts']],
    ['from the home of the person', 'Wrote 2 lines to ~\\shop\\api\\Thing.ts', ['~\\shop\\api\\Thing.ts']],
    ['from the folder above', 'see ../shop-api/src/x.ts', ['../shop-api/src/x.ts']],
    ['at the end of a sentence', 'It is in docs/plan.md.', ['docs/plan.md']],
    ['two of them', 'src/a.ts and src/b.ts', ['src/a.ts', 'src/b.ts']],
    ['in a table a terminal has drawn', '\u2502src/a.ts\u2502src/b.ts\u2502', ['src/a.ts', 'src/b.ts']],
    ['a folder of a page with a place for a value', 'app/[locale]/(shop)/page.tsx', ['app/[locale]/(shop)/page.tsx']],
    ['letters of any language', 'docs/\u0444\u0430\u0439\u043B.md', ['docs/\u0444\u0430\u0439\u043B.md']],
    ['as an address', 'file:///C:/work/my%20shop/a.ts#L7', ['C:/work/my shop/a.ts @7']],
    ['without an ending, when it has folders', 'bin/run', ['bin/run']],
  ])('%s', (_what, text, paths) => {
    expect(found(text)).toStrictEqual(paths);
  });

  it.each<[string, string]>([
    ['as a compiler', 'src/a.ts:12:5 - error TS2322'],
    ['as an older one', 'src/a.ts(12,5): error TS2322'],
    ['as in a link', 'src/a.ts#L12'],
    ['in words', '"src/a.ts", line 12'],
  ])('with a line, written %s', (_how, text) => {
    expect(found(text)).toStrictEqual(['src/a.ts @12']);
  });

  it.each(['src/a.ts:12-15', 'src/a.ts:12:5', '"C:\\my shop\\a.ts:12-15"'])('all that is written after it about lines belongs to it, so a click there leads to the first one: %s', (text) => {
    const [first] = mentionsIn(text);
    expect([first?.line, text.slice(first?.from, first?.to)]).toStrictEqual([12, text.replaceAll('"', '')]);
  });

  it('with a space in it: from the longest one to the shortest, because only the disk knows where it ends', () => {
    expect(found('Wrote 1 line to C:\\My Shop\\the plan.md in a.ts now')).toStrictEqual(['C:\\My Shop\\the plan.md in a.ts', 'C:\\My Shop\\the plan.md', 'C:\\My', 'Shop\\the', 'plan.md', 'a.ts']);
    expect(found('* Read(C:\\My Shop\\plan.md)')).toStrictEqual(['C:\\My Shop\\plan.md', 'C:\\My', 'Shop\\plan.md']);
    expect(found('the file `my plan.md` is there')).toStrictEqual(['my plan.md', 'plan.md']);
  });

  it('with a space in it on a Mac too, where the root is only a stroke. Between two words that is none', () => {
    expect(found('Wrote to /Users/me/My Shop/the plan.md now')).toStrictEqual(['/Users/me/My Shop/the plan.md', '/Users/me/My', 'Shop/the', 'plan.md']);
    expect(found('* Read(/Users/me/My Shop/plan.md)')[0]).toBe('/Users/me/My Shop/plan.md');
    expect(found('and / or the plan.md, and/or my plan.md')).toStrictEqual(['plan.md', 'and/or', 'plan.md']);
  });

  it.each<[string, string]>([
    ['an address of the web', 'https://example.com/docs/page.html and ftp://example.com/a.txt'],
    ['a number of a version', 'version 2.1.358, 0.5 s'],
    ['ordinary words', 'Everything is done. What next?'],
    ['a share of another computer: to look there would say who the person is', '\\\\server\\share\\a.txt'],
  ])('nothing in %s', (_what, text) => {
    expect(found(text)).toStrictEqual([]);
  });

  it('says where in the text each of them stands', () => {
    const text = 'see "src/a.ts", and b.md:3!';
    expect(mentionsIn(text).map(({ from, to }) => text.slice(from, to))).toStrictEqual(['src/a.ts', 'b.md:3']);
  });
});

describe('the address behind a link', () => {
  it.each<[string, string, number | null]>([
    ['file:///C:/work/my%20shop/a.ts#L7', 'C:/work/my shop/a.ts', 7],
    ['file:///work/a.ts', '/work/a.ts', null],
    ['file://C:/work/a.ts', 'C:/work/a.ts', null],
    ['docs/plan.md', 'docs/plan.md', null],
    ['docs/plan.md#what-to-do', 'docs/plan.md', null],
    ['C:/work/notes.md', 'C:/work/notes.md', null],
    ['C:\\work\\100%25.md', 'C:\\work\\100%.md', null],
  ])('%s leads to a file', (address, path, line) => {
    expect(placeIn(address)).toStrictEqual({ path, line });
  });

  it.each(['https://example.com/a.ts', 'mailto:a@example.com', 'file://server/share/a.ts', '//server/share/a.ts', '\\\\server\\share\\a.ts', '#top', '', '%E0%A4%A', '%5C%5Cserver%5Cshare', '%2F/server/share', 'java%73cript:alert(1)'])('"%s" leads to none here', (address) => {
    expect(placeIn(address)).toBeNull();
  });
});

describe('paths on a screen', () => {
  const shown = (...lines: readonly string[]): readonly string[] => mentionsOn(lines).map(({ path }) => path);

  it('one that is broken at a hyphen, before the line is full, is put together again', () => {
    expect(shown('* Added ~\\work\\5e966244-', '7aa4-49c4\\shop\\copy-', 'rA\\apps\\order-', '  controller.ts (+1 -0)', 'and more')).toContain('~\\work\\5e966244-7aa4-49c4\\shop\\copy-rA\\apps\\order-controller.ts');
    expect(shown('Read order-', 'controller.ts')).toStrictEqual(['order-controller.ts', 'controller.ts']);
  });

  it('says where it begins and where it ends', () => {
    expect(mentionsOn(['', 'see src/a-', '  b.ts:7, please']).filter(({ path }) => path === 'src/a-b.ts')).toStrictEqual([{ path: 'src/a-b.ts', line: 7, from: { row: 1, column: 4 }, to: { row: 2, column: 8 } }]);
  });

  it('after a sign that no path has nothing goes on, and an empty line ends it too', () => {
    expect(shown('It is in docs/plan.md, "', 'src/a.ts')).toStrictEqual(['docs/plan.md', 'src/a.ts']);
    expect(shown('- docs/', '', 'plan.md')).toStrictEqual(['plan.md']);
    expect(shown('src/a,', 'b.ts')).toStrictEqual(['src/a', 'b.ts']);
  });
});
