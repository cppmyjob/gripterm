import { describe, expect, it } from 'vitest';
import { type OwnTheme, USUAL_THEME, freeThemeName, inUse, ownThemeOf, themeOf, withOther, withTheme } from './own';
import type { Theme } from './theme';
import { GRIPTERM, READY } from './themes';

const PLAIN = '{"background":"#101010","foreground":"#eeeeee"}';
const own = (id: string, name = id): OwnTheme => ownThemeOf(id, PLAIN.replace('{', `{"name":"${name}",`));
const themeCalled = (name: string): Theme => ({ ...GRIPTERM, name });
const MINE = [own('evening', 'My evening'), own('day', 'Day')];

describe('a theme of the person', () => {
  it('looks as it did before when nobody can read its file any more, and says why', () => {
    const before = own('evening');
    expect(ownThemeOf('evening', '{', before)).toStrictEqual({ id: 'evening', theme: before.theme, wrong: { why: 'It breaks off here: a bracket is still open.', line: 1 } });
    expect([ownThemeOf('evening', '').theme, ownThemeOf('evening', PLAIN).theme?.name]).toStrictEqual([null, 'evening']);
  });

  it('may be called like one that is there from the beginning', () => {
    expect([themeOf({ kind: 'own', id: 'DAY' }, MINE)?.background, themeOf({ kind: 'ready', id: 'day' }, MINE)]).toStrictEqual(['#101010', READY.day]);
  });
});

it('the window looks as usual when its theme is not there, and the person hears it', () => {
  const evening = { kind: 'own', id: 'evening' } as const;
  expect(inUse(evening, MINE)).toStrictEqual({ theme: MINE[0]?.theme, choice: evening, says: null });
  const gone = { theme: GRIPTERM, choice: USUAL_THEME, says: 'The theme \u201Cnight\u201D is not here, so the window looks as usual.' };
  expect([inUse({ kind: 'own', id: 'night' }, MINE), inUse({ kind: 'ready', id: 'night' }, []), inUse({ kind: 'own', id: 'night' }, [ownThemeOf('night', '{')])]).toStrictEqual([gone, gone, gone]);
});

describe('a theme that somebody brings', () => {
  const names = (found: ReturnType<typeof withTheme>): unknown => ('taken' in found ? found : [found.id, found.after.map(({ id, theme }) => `${id}: ${theme?.name}`)]);

  it('gets a file of its own, called like it as far as that is a name for a file', () => {
    expect([names(withTheme(MINE, themeCalled('Night: two'), null)), names(withTheme([], themeCalled('con'), null)), names(withTheme([], themeCalled('\u2605'), null))]).toStrictEqual([['night-two', ['evening: My evening', 'day: Day', 'night-two: Night: two']], ['theme-con', ['theme-con: con']], ['theme', ['theme: \u2605']]]);
  });

  it('is not put in the place of another one of its name before the person has said so, and can stand beside it', () => {
    const again = themeCalled('my EVENING');
    expect([names(withTheme(MINE, again, null)), names(withTheme(MINE, again, 'replace')), names(withTheme(MINE, again, 'beside'))]).toStrictEqual([{ taken: 'my EVENING' }, ['evening', ['evening: my EVENING', 'day: Day']], ['my-evening-2', ['evening: My evening', 'day: Day', 'my-evening-2: my EVENING 2']]]);
    const two = withTheme([...MINE, own('x', 'Day 2')], themeCalled('Day'), 'beside');
    expect('after' in two ? two.after.at(-1)?.theme?.name : two).toBe('Day 3');
    const long = withTheme([own('long', 'x'.repeat(48))], themeCalled('x'.repeat(48)), 'beside');
    expect('after' in long ? long.after.at(-1)?.theme?.name : long).toBe(`${'x'.repeat(46)} 2`);
  });
});

it('a name that nobody has is taken as it is, and a number is set behind one that somebody has', () => {
  expect([freeThemeName('My theme', []), freeThemeName('My theme', ['my THEME', 'My theme 2'])]).toStrictEqual(['My theme', 'My theme 3']);
});

it('a theme becomes another one, and is not called like one beside it', () => {
  const change = (id: string, name: string): unknown => { const next = withOther(MINE, id, themeCalled(name)); return 'refused' in next ? next : next.after.map(({ id: one, theme }) => `${one}: ${theme?.name}`); };
  expect([change('evening', 'My EVENING'), change('evening', 'Night'), change('evening', 'day'), change('night', 'Night')]).toStrictEqual([
    ['evening: My EVENING', 'day: Day'], ['evening: Night', 'day: Day'], { refused: 'Another one is called \u201Cday\u201D already.' }, { refused: 'This theme is not here any more.' },
  ]);
});
