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

describe('a picture of the screen, drawn on another one', () => {
  const FEEDS: readonly (readonly [string, string])[] = [
    ['words and colours', `one\r\n${ESC}[31mred${ESC}[0m two`],
    ['wide signs', '\u2705 \u{1F642} \u4E2D\u6587 end'],
    ['what was scrolled away', Array.from({ length: 30 }, (_, line) => `line ${line}`).join('\r\n')],
    ['a full screen program', `before\r\n${ESC}[?1049h${ESC}[2J${ESC}[3;5Hfull`],
    ['a scroll region', `${ESC}[2J${ESC}[3;6r${ESC}[6;1Hlast`],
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

  it('is taken between two pieces and not in the middle of one', async () => {
    const screen = new Screen(SIZE, null);
    screen.feed('first');
    const taken = picture(screen);
    screen.feed('second');
    expect(await taken).toBe('first');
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

  it('comes with its size', async () => {
    const screen = screenWith('x');
    screen.resize({ cols: 60, rows: 10 });
    expect(await new Promise((resolve) => { screen.picture(({ size }) => { resolve(size); }); })).toStrictEqual({ cols: 60, rows: 10 });
  });
});

describe('what the screen says for itself', () => {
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
    await vi.waitFor(() => { expect(screen.unread).toBe(0); });
    expect(screen.shows).toBe(false);
    screen.feed('\r\n\n  ?');
    await vi.waitFor(() => { expect(screen.shows).toBe(true); });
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
