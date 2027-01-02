import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { GRIPTERM, READY, type ThemeChoice, USUAL_THEME, lookOf } from '@gripterm/core';
import type { ThemesLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Themes } from './themes';

const SOON = { timeout: 40_000 };
const EVENING = '{"name":"My evening","background":"#1c1724","foreground":"#ece6f2"}';
const own = (id: string): ThemeChoice => ({ kind: 'own', id });

let data = '';
let chosen: ThemeChoice = USUAL_THEME;
let told: ThemesLetter[] = [];
/** What goes to the bin; a word when it does not take anything. */
let refuses: string | null = null;
let themes: Themes;
const place = (name: string): string => path.join(data, 'themes', name);
let written = 0;
/** No two of them are written in the same moment, as with a person. */
function write(name: string, text: Buffer | string): void {
  mkdirSync(path.join(data, 'themes'), { recursive: true });
  writeFileSync(place(name), text);
  written += 1;
  utimesSync(place(name), written, written);
}
/** The names of those the person has made, and why nobody can read one. */
const said = ({ all }: ThemesLetter = themes.letter): readonly unknown[] => all.flatMap(({ choice, name, wrong }) => (choice.kind === 'own' ? [[choice.id, name, wrong === null ? null : `${wrong.line}: ${wrong.why}`]] : []));
const paper = (): string => themes.letter.look.window.base;

beforeEach(async () => {
  data = mkdtempSync(path.join(tmpdir(), 'gripterm-themes-'));
  [chosen, told, refuses] = [USUAL_THEME, [], null];
  await openAgain();
});
/** As at the next start of the program. */
async function openAgain(): Promise<void> {
  themes = await Themes.open({
    data, chosen: () => chosen, choose: (theme) => { chosen = theme; }, changed: (letter) => { told.push(letter); },
    toTheBin: async (file) => { if (refuses === null) rmSync(file); return await Promise.resolve(refuses === null ? null : { refused: refuses }); },
  });
}
afterEach(() => {
  themes.end();
  rmSync(data, { recursive: true, force: true });
});

describe('the themes of the person', () => {
  it('there are only those from the beginning before they have made one, and the window looks as usual', () => {
    expect(themes.letter.all.map(({ name }) => name)).toStrictEqual(Object.values(READY).map(({ name }) => name));
    expect([themes.letter.choice, themes.letter.look, themes.letter.says]).toStrictEqual([USUAL_THEME, lookOf(GRIPTERM), null]);
  });

  it('lie in a folder, and what is written there by hand is seen soon. One that nobody can read any more looks as before and says why', async () => {
    write('evening.json', EVENING);
    chosen = own('evening');
    themes.begin();
    await expect.poll(() => said(), SOON).toStrictEqual([['evening', 'My evening', null]]);
    expect(paper()).toBe('#1c1724');
    write('evening.json', `{\n"background":"#1c1724",\n"foreground":"white"}`);
    await expect.poll(() => said(), SOON).toStrictEqual([['evening', 'My evening', '3: "foreground" has to be a colour such as "#e0787a".']]);
    expect([paper(), themes.letter.says]).toStrictEqual(['#1c1724', null]);
    write('evening.json', EVENING.replace('#1c1724', '#201020'));
    await expect.poll(paper, SOON).toBe('#201020');
    rmSync(place('evening.json'));
    await expect.poll(() => themes.letter.says, SOON).toBe('The theme \u201Cevening\u201D is not here, so the window looks as usual.');
    expect([paper(), chosen]).toStrictEqual([GRIPTERM.background, own('evening')]);
  });

  it('stand there by the names of their files. One that is not written in the letters of today says so', async () => {
    write('b.json', EVENING);
    write('a.json', Buffer.from(`\uFEFF${EVENING}`, 'utf16le'));
    await openAgain();
    expect(said()).toStrictEqual([['a', 'a', 'null: This file is not written in UTF-8. Save it so.'], ['b', 'My evening', null]]);
  });

  it('the window has another one when they choose it, and everybody hears it', () => {
    themes.choose({ kind: 'ready', id: 'day' });
    expect([chosen, told.at(-1)?.look]).toStrictEqual([{ kind: 'ready', id: 'day' }, lookOf(READY.day)]);
  });
});

it('the agents hear whether they draw on light paper, and which colours it has', () => {
  expect([themes.paper, themes.colours]).toStrictEqual(['dark', null]);
  themes.choose({ kind: 'ready', id: 'day' });
  expect([themes.paper, themes.colours]).toStrictEqual(['light', { ink: READY.day.foreground, paper: READY.day.background }]);
});

describe('a theme from somebody else', () => {
  const add = async (text: string, when?: 'beside' | 'replace'): Promise<unknown> => await themes.knows['add-theme']({ text, called: 'from a file', when });

  it('gets a file of its own and is in the window at once, and a name that is taken is not written over before the person has said so', async () => {
    expect(await add(EVENING)).toStrictEqual({ id: 'my-evening', taken: null });
    expect([chosen, told.map(({ look }) => look.window.base)]).toStrictEqual([own('my-evening'), ['#1c1724']]);
    expect([said(told.at(-1)), readFileSync(place('my-evening.json'), 'utf8')]).toStrictEqual([[['my-evening', 'My evening', null]], `${JSON.stringify(JSON.parse(EVENING), null, 2)}\n`]);
    const other = EVENING.replace('#1c1724', '#000000');
    expect([await add(other), readFileSync(place('my-evening.json'), 'utf8').includes('#1c1724')]).toStrictEqual([{ id: null, taken: 'My evening' }, true]);
    expect([await add(other, 'beside'), chosen, await add(other, 'replace'), chosen]).toStrictEqual([{ id: 'my-evening-2', taken: null }, own('my-evening-2'), { id: 'my-evening', taken: null }, own('my-evening')]);
    expect([said(), readFileSync(place('my-evening.json'), 'utf8').includes('#000000')]).toStrictEqual([[['my-evening', 'My evening', null], ['my-evening-2', 'My evening 2', null]], true]);
  });

  it('without a name is called like its file, and one that nobody can read changes nothing and says why and where', async () => {
    expect([await add('{"background":"#000","foreground":"#fff"}'), said()]).toStrictEqual([{ id: 'from-a-file', taken: null }, [['from-a-file', 'from a file', null]]]);
    told = [];
    expect([await add('{\n"background":"#000"\n"foreground":"#fff"}'), await add(''), told, said()]).toStrictEqual([{ refused: 'Line 3: A comma is missing before this, or a bracket is.' }, { refused: 'There is nothing in it.' }, [], [['from-a-file', 'from a file', null]]]);
  });

  it('is not written where somebody has just put a file of that name, and they see that one soon', async () => {
    write('my-evening.json', EVENING.replace('My evening', 'Another'));
    expect(await add(EVENING)).toStrictEqual({ refused: 'There is a file with this name already. It is shown now: do it once more.' });
    await expect.poll(() => said(), SOON).toStrictEqual([['my-evening', 'Another', null]]);
  });
});

describe('what the person does with one of theirs', () => {
  beforeEach(async () => {
    write('evening.json', EVENING);
    await openAgain();
  });

  it('changes it, and not one that is gone. The window stays with the one it has', async () => {
    const change = async (id: string, text: string): Promise<unknown> => await themes.knows['change-theme']({ id, text });
    expect([await change('evening', EVENING.replace('My evening', 'Night')), said()]).toStrictEqual([{}, [['evening', 'Night', null]]]);
    expect([await change('night', EVENING), await change('evening', '{')]).toStrictEqual([{ refused: 'This theme is not here any more.' }, { refused: 'Line 1: It breaks off here: a bracket is still open.' }]);
    expect(chosen).toStrictEqual(USUAL_THEME);
  });

  it('takes it away, and the window looks as usual when it had that one, without a word', async () => {
    chosen = own('evening');
    refuses = 'The bin is full.';
    expect([await themes.knows['drop-theme']({ id: 'evening' }), said(), existsSync(place('evening.json'))]).toStrictEqual([{ refused: 'The bin is full.' }, [['evening', 'My evening', null]], true]);
    refuses = null;
    expect([await themes.knows['drop-theme']({ id: 'evening' }), said(told.at(-1)), existsSync(place('evening.json')), chosen, themes.letter.says]).toStrictEqual([{}, [], false, USUAL_THEME, null]);
    expect(await themes.knows['drop-theme']({ id: 'evening' })).toStrictEqual({ refused: 'This theme is not here any more.' });
  });

  it('takes another one away, and the window stays as it is', async () => {
    themes.choose({ kind: 'ready', id: 'day' });
    await themes.knows['drop-theme']({ id: 'evening' });
    expect(chosen).toStrictEqual({ kind: 'ready', id: 'day' });
  });

  it('gives it away as its file says it, and one from the beginning too, which has no file', async () => {
    const more = EVENING.replace('}', ',"author":"Ann"}');
    write('evening.json', more);
    await openAgain();
    expect(await themes.knows.theme({ theme: own('evening') })).toStrictEqual({ path: place('evening.json'), text: more });
    const ready = await themes.knows.theme({ theme: { kind: 'ready', id: 'day' } });
    expect(ready).toMatchObject({ path: null, text: expect.stringContaining('"name": "Day"') as string });
    expect(await themes.knows.theme({ theme: { kind: 'ready', id: 'evening' } })).toStrictEqual({ refused: 'This theme is not here any more.' });
  });
});

it('the page has the colours of the window before it has heard a word, and the browser draws its own parts for that paper', () => {
  const html = '<!doctype html>\n<!-- html -->\n<html lang="en"><body></body></html>';
  const dressed = (): string => themes.dressed(html);
  expect(dressed()).toMatch(/^<!doctype html>\n<!-- html -->\n<html style="--base:#10191e;.*;--bad:#[0-9a-f]{6};.*color-scheme:dark" lang="en"><body>/u);
  themes.choose({ kind: 'ready', id: 'day' });
  expect(dressed()).toMatch(/<html style="--base:#[0-9a-f]{6};.*color-scheme:light" lang/u);
  expect(vi.isFakeTimers()).toBe(false);
});
