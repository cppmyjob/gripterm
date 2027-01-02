import { describe, expect, it } from 'vitest';
import { textOfTheme, themeIn, themeName } from './theme';
import { READY } from './themes';

const read = (text: string, called = 'my file'): unknown => { const found = themeIn(text, called); return 'theme' in found ? found.theme : found.wrong; };
const PLAIN = { name: 'my file', background: '#101010', foreground: '#eeeeee', cursor: undefined, selection: undefined, terminal: {}, window: {}, more: {}, moreOfWindow: {} };

describe('the file of a theme', () => {
  it('is a scheme of Windows Terminal, as somebody copies it from the settings there: with comments, and with commas too many', () => {
    const copied = `{
      // from a friend
      "name": "One",
      "background": "#101010", "foreground": "#EEE", /* white */
      "red": "#E06C75", "magenta": "#c678dd", "brightPurple": "#d2aae6",
      "cursorColor": "#ffffff", "selectionBackground": "#3e4451",
    },`;
    expect(read(copied)).toStrictEqual({ ...PLAIN, name: 'One', cursor: '#ffffff', selection: '#3e4451', terminal: { red: '#e06c75', purple: '#c678dd', brightPurple: '#d2aae6' } });
  });

  it('names what only this window has, and keeps what we do not know', () => {
    const text = '{"background":"#101010","foreground":"#eeeeee","author":"Ann","window":{"bar":"#6a4a8c","veil":"#ffffff1c","later":1}}';
    expect(read(text)).toStrictEqual({ ...PLAIN, window: { bar: '#6a4a8c', veil: '#ffffff1c' }, more: { author: 'Ann' }, moreOfWindow: { later: 1 } });
  });

  it('says the same when it is written and read again, and Windows Terminal understands it', () => {
    const mine = { ...PLAIN, name: 'Mine', cursor: '#ffffff', selection: '#333333', terminal: { brightRed: '#ff0000', purple: '#c678dd' }, window: { bar: '#6a4a8c' }, more: { author: 'Ann' }, moreOfWindow: { later: 1 } };
    for (const theme of [mine, ...Object.values(READY)]) expect(read(textOfTheme(theme), 'x')).toStrictEqual({ cursor: undefined, selection: undefined, ...theme });
    expect(Object.keys(JSON.parse(textOfTheme(mine)) as object)).toStrictEqual(['name', 'background', 'foreground', 'cursorColor', 'selectionBackground', 'purple', 'brightRed', 'window', 'author']);
  });

  it.each<[string, string, string, number | null]>([
    ['nothing in it', '  \n', 'There is nothing in it.', null],
    ['no brackets', '"dark"', 'A theme has to be something in curly brackets, with a "background" and a "foreground" in it.', 1],
    ['no paper', '{\n"foreground":"#eee"}', '"background" is missing.', 1],
    ['a colour by its name', '{\n"background":"#101010",\n"foreground":"white"}', '"foreground" has to be a colour such as "#e0787a".', 3],
    ['one of the sixteen that is none', '{"background":"#101010","foreground":"#eee",\n\n"brightRed":7}', '"brightRed" has to be a colour such as "#e0787a".', 3],
    ['one that shines through where it cannot', '{"background":"#101010","foreground":"#eee","window":{\n"bar":"#6a4a8c80"}}', '"bar" has to be a colour such as "#e0787a".', 2],
    ['a veil that is none', '{"background":"#101010","foreground":"#eee","window":{\n"veil":"thin"}}', '"veil" has to be a colour such as "#e0787a", or "#e0787a80" when what lies below shines through.', 2],
    ['a name that is no name', '{"background":"#101010","foreground":"#eee",\n"name":1}', '"name" has to be words in quotation marks.', 2],
    ['a window that is no window', '{"background":"#101010","foreground":"#eee",\n"window":"dark"}', '"window" has to be something in curly brackets.', 2],
    ['a bracket too few', '{"background":"#101010",\n"foreground":"#eee"', 'It breaks off here: a bracket is still open.', 2],
  ])('with %s it is said what is wrong, and in which line', (_what, text, why, line) => {
    expect(read(text)).toStrictEqual({ why, line });
  });
});

it('a name is one line, and has an end', () => {
  expect([themeName('  My\n evening\t '), themeName('x'.repeat(60)).length]).toStrictEqual(['My evening', 48]);
});
