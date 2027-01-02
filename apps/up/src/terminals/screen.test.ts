import type { Seen } from '@gripterm/core';
import { SCROLLBACK } from '@gripterm/protocol';
import { describe, expect, it, vi } from 'vitest';
import { Screen } from './screen';

const ESC = '\u001B';
const SIZE = { cols: 40, rows: 8 };

const screenWith = (...pieces: readonly string[]): Screen => {
  const screen = new Screen(SIZE, null);
  for (const piece of pieces) screen.feed(piece);
  return screen;
};
const picture = async (screen: Screen): Promise<string> => await new Promise((resolve) => { screen.picture(({ text }) => { resolve(text); }); });
const look = async (screen: Screen): Promise<Seen> => await new Promise((resolve) => { screen.look(resolve); });

describe('a picture of the screen, drawn on another one', () => {
  const FEEDS: readonly (readonly [string, string])[] = [
    ['words and colours', `one\r\n${ESC}[31mred${ESC}[0m two`],
    ['wide signs', '\u2705 \u{1F642} \u4E2D\u6587 end'],
    ['what was scrolled away', Array.from({ length: 30 }, (_, line) => `line ${line}`).join('\r\n')],
    ['a full screen program', `before\r\n${ESC}[?1049h${ESC}[2J${ESC}[3;5Hfull`],
    ['a scroll region', `${ESC}[2J${ESC}[3;6r${ESC}[6;1Hlast`],
    ['an empty row, and one below that went on from it once', `${ESC}[?1049h${'a'.repeat(50)}${ESC}[1;1H${ESC}[K`],
    ['a wide sign that found no room in its row', `${ESC}[?1049h${'a'.repeat(39)}\u4E2D\u6587`],
    ['a full screen, and a colour that is still in use', `${ESC}[?1049h${'a'.repeat(40)}${ESC}[41mb`],
  ];

  it.each(FEEDS)('%s: goes on exactly like the first', async (_what, feed) => {
    const first = screenWith(feed);
    const second = screenWith(await picture(first));
    const more = `\r\nmore${ESC}[1Gagain\r\n\r\nend`;
    first.feed(more);
    second.feed(more);
    expect(await picture(second)).toBe(await picture(first));
  });

  it.each([
    ['above a last row that is full to its edge', `${ESC}[8;1H${' '.repeat(40)}${ESC}[5;3H`],
    ['above a full row with nothing below it', `${ESC}[6;1H${'-'.repeat(40)}${ESC}[5;3H`],
    ['above a last row that ends with a wide sign', `${ESC}[8;1H${'\u4E2D'.repeat(20)}${ESC}[5;3H`],
    ['behind the last cell of the last row', `${ESC}[8;1H${'a'.repeat(40)}`],
    ['in the first cell', `${ESC}[8;1H${' '.repeat(40)}${ESC}[H`],
  ])('the cursor is where it was: %s', async (_where, feed) => {
    const first = screenWith(`${ESC}[?1049h${feed}`);
    const second = screenWith(await picture(first));
    first.feed('!');
    second.feed('!');
    const [here, there] = await Promise.all([look(first), look(second)]);
    expect(there).toStrictEqual(here);
  });

  it.each([
    ['a hidden cursor', `${ESC}[?25l`],
    ['the way the mouse is reported', `${ESC}[?1000h${ESC}[?1006h`],
    ['an update that is still open', `${ESC}[?2026h`],
  ])('carries %s', async (_what, state) => {
    expect(await picture(screenWith(`x${state}`))).toContain(state.slice(state.lastIndexOf(ESC)));
  });

  it.each([
    ['taken back', `${ESC}[?25l${ESC}[?1006h${ESC}[?25h${ESC}[?1006l`],
    ['undone by a full reset', `${ESC}[?25l${ESC}[?1006h${ESC}[3;6r${ESC}c`],
    ['undone by a soft reset', `${ESC}[?25l${ESC}[3;6r${ESC}[!p`],
  ])('does not carry a state that was %s', async (_what, states) => {
    const drawn = await picture(screenWith(`${states}x`));
    expect(drawn).not.toContain('?25l');
    expect(drawn).not.toMatch(/\d+;\d+r/u);
  });

  it('is read line by line, and one that was too long for it is one line', async () => {
    const screen = screenWith(`${'a'.repeat(50)}\r\nsecond\r\n`);
    await picture(screen);
    expect(screen.lines(200).slice(0, 2)).toStrictEqual(['a'.repeat(50), 'second']);
    expect([screen.lines(6)[0], screen.lines(5)[0]]).toStrictEqual(['second', '']);
  });

  it('tells where the links in it lead', async () => {
    const screen = new Screen(SIZE, null);
    const addresses: string[] = [];
    screen.onLink((address) => { addresses.push(address); });
    screen.feed(`${ESC}]8;;file:///work/a.ts\u0007a.ts${ESC}]8;;\u0007 ${ESC}]8;id=1;docs/a;b.md${ESC}\\b${ESC}]8;;${ESC}\\`);
    await picture(screen);
    expect(addresses).toStrictEqual(['file:///work/a.ts', 'docs/a;b.md']);
  });

  it('says where the links lead, which its text does not', async () => {
    const screen = screenWith(`${ESC}]8;;docs/plan.md\u0007the plan${ESC}]8;;\u0007`);
    expect(await new Promise((resolve) => { screen.picture(({ links }) => { resolve(links); }); })).toStrictEqual([{ words: 'the plan', address: 'docs/plan.md' }]);
  });

  it('is taken between two pieces and not in the middle of one', async () => {
    const screen = new Screen(SIZE, null);
    screen.feed('first');
    const taken = picture(screen);
    screen.feed('second');
    // With the address of the cursor behind it.
    expect(await taken).toBe(`first${ESC}[1;6H`);
  });

  it('keeps as many lines above the screen as the page does', async () => {
    const screen = screenWith(Array.from({ length: SCROLLBACK + 500 }, (_, line) => `line ${line}.`).join('\r\n'));
    const drawn = await picture(screen);
    expect(drawn.split('\r\n')).toHaveLength(SCROLLBACK + SIZE.rows);
    expect(drawn).toContain(`line ${SCROLLBACK + 499}.`);
  });

  it('has the scroll region of this buffer and of this size, and no old one', async () => {
    const regions = async (screen: Screen): Promise<readonly string[]> => await new Promise((resolve) => { screen.picture(({ text }) => { resolve([...text.matchAll(/\[(\d+;\d+)r/gu)].map(([, region = '']) => region)); }); });
    const screen = new Screen(SIZE, null);
    screen.feed(`${ESC}[2;4r${ESC}[?1049h${ESC}[1;5r`);
    const inside = await regions(screen);
    screen.feed(`${ESC}[?1049l`);
    const outside = await regions(screen);
    // The next full screen begins without the region of the last one.
    screen.feed(`${ESC}[?1049h`);
    const again = await regions(screen);
    screen.feed(`${ESC}[?1049l`);
    screen.resize({ cols: SIZE.cols, rows: SIZE.rows + 4 });
    expect([inside, outside, again, await regions(screen)]).toStrictEqual([['1;5'], ['2;4'], [], []]);
  });

  /** The panel of files opens and takes a part of the room. The agent draws itself anew then, and leaves out what is empty. */
  it('looks the same after the screen has become narrower', async () => {
    const first = new Screen({ cols: 60, rows: SIZE.rows }, null);
    first.feed(`${ESC}[?1049h${ESC}[3;1H${'old '.repeat(15)}`);
    first.resize(SIZE);
    first.feed(`${ESC}[1;1H${'a'.repeat(50)}${ESC}[1;1H${ESC}[KUpdated${ESC}[2;1H${ESC}[K4${ESC}[1Cfiles${ESC}[3;1H${ESC}[Knew`);
    const second = screenWith(await picture(first));
    const [here, there] = await Promise.all([look(first), look(second)]);
    expect(there.rows).toStrictEqual(here.rows);
    expect(here.rows.slice(0, 4)).toStrictEqual(['Updated', '4 files', 'new', '']);
    expect(first.lines(SIZE.rows)).toStrictEqual(here.rows);
  });

  it('comes with its size', async () => {
    const screen = screenWith('x');
    screen.resize({ cols: 60, rows: 10 });
    expect(await new Promise((resolve) => { screen.picture(({ size }) => { resolve(size); }); })).toStrictEqual({ cols: 60, rows: 10 });
  });
});

describe('what somebody sees who looks for the line to write in', () => {
  it('is the part in front, once with what is pale and once without', async () => {
    const lines = Array.from({ length: 20 }, (_, line) => `line ${line}\r\n`).join('');
    const { rows, written, cursor } = await look(screenWith(lines, `> ${ESC}[2mTry this${ESC}[0m\r\n> half ${ESC}[2ma phrase`));
    expect([rows.length, rows.slice(-2), written.slice(-3), cursor]).toStrictEqual([SIZE.rows, ['> Try this', '> half a phrase'], ['line 19', '>', '> half'], 7]);
  });

  it('a cursor that the program draws over its hint belongs to that. One over a word does not', async () => {
    const drawn = (sign: string, rest: string): string => `\r\n> ${ESC}[7m${sign}${ESC}[0m${rest}${ESC}[?25l`;
    const { written, cursor } = await look(screenWith(drawn('T', `${ESC}[2mry this${ESC}[0m`), drawn('T', ''), drawn('\u4E2D', '\u6587 x'), drawn(' ', '')));
    expect([written.slice(1, 5), cursor]).toStrictEqual([['>', '> T', '> \u4E2D\u6587 x', '>'], null]);
  });

  it('knows whether the program tells pastes from keys', async () => {
    const [one, other] = [screenWith(`${ESC}[?2004h`), screenWith('x')];
    await Promise.all([look(one), look(other)]);
    expect([one.knowsPastes, other.knowsPastes]).toStrictEqual([true, false]);
  });
});

describe('what the screen says for itself', () => {
  it('tells the program its colours when it asks, as they are at that moment, and says nothing when nobody is to tell them', async () => {
    const window: { colours: { readonly ink: string; readonly paper: string } | null } = { colours: { ink: '#1d2a31', paper: '#fcfdfd' } };
    const screen = new Screen(SIZE, null, window);
    const answers: string[] = [];
    screen.onAnswer((text) => { answers.push(text); });
    // Once closed in the way of today and once in the old one. Whoever sets a colour asks nothing.
    screen.feed(`${ESC}]10;?${ESC}\\${ESC}]11;?\u0007${ESC}]11;#ffffff\u0007`);
    await look(screen);
    window.colours = null;
    screen.feed(`${ESC}]11;?\u0007`);
    await look(screen);
    expect(answers).toStrictEqual([`${ESC}]10;rgb:1d1d/2a2a/3131${ESC}\\`, `${ESC}]11;rgb:fcfc/fdfd/fdfd${ESC}\\`]);
  });

  it('answers the program when it asks who it is talking to', async () => {
    const screen = new Screen(SIZE, null);
    const answers: string[] = [];
    screen.onAnswer((text) => { answers.push(text); });
    screen.feed(`${ESC}[c${ESC}[6n`);
    await picture(screen);
    expect(answers).toStrictEqual([`${ESC}[?1;2c`, `${ESC}[1;1R`]);
  });

  it('knows whether there is anything to read', async () => {
    const screen = new Screen(SIZE, null);
    screen.feed('\u001B[2J\u001B]0;a title\u0007\u001B[?25l');
    await vi.waitFor(() => { expect(screen.unread).toBe(0); }, 40_000);
    expect(screen.shows).toBe(false);
    screen.feed('\r\n\n  ?');
    await vi.waitFor(() => { expect(screen.shows).toBe(true); }, 40_000);
  });

  it('tells a new title', async () => {
    const screen = new Screen(SIZE, null);
    const titles: string[] = [];
    screen.onTitle((title) => { titles.push(title); });
    screen.feed(`${ESC}]0;one\u0007${ESC}]2;two\u0007`);
    await picture(screen);
    expect(titles).toStrictEqual(['one', 'two']);
  });

  it('is silent after it was thrown away, whatever was planned and whatever still comes', async () => {
    const complaints = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const screen = new Screen(SIZE, null);
    const heard: string[] = [];
    screen.onAnswer((text) => { heard.push(text); });
    const use = (): void => {
      screen.feed(`${ESC}[c`);
      screen.resize({ cols: 50, rows: 9 });
      screen.picture(() => { heard.push('picture'); });
    };
    use();
    screen.dispose();
    use();
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(heard).toStrictEqual([]);
    expect(complaints).not.toHaveBeenCalled();
  });

  it('says how much it has not read yet, and when it has', async () => {
    const screen = new Screen(SIZE, null);
    const behind: number[] = [];
    screen.onRead((left) => { behind.push(left); });
    screen.feed('12345');
    screen.feed('678');
    expect(screen.unread).toBe(8);
    await picture(screen);
    expect(behind).toStrictEqual([3, 0]);
  });
});

it('whoever looks at a screen that is thrown away sees nothing, and does not wait for ever', async () => {
  const screen = new Screen({ cols: 20, rows: 3 }, null);
  screen.feed('there');
  const looking = look(screen);
  screen.dispose();
  const nothing = { rows: [], written: [], cursor: null };
  expect([await looking, await look(screen)]).toStrictEqual([nothing, nothing]);
});
