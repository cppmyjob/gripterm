import { READY, USUAL_THEME, ownThemeOf } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wordsIn } from '../testing/files-page';
import { find, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';
import { EVENING, EVENING_TEXT, MINE, openThemes, pressThere, sayThemes, settles, tiles } from '../testing/themes';

beforeEach(async () => {
  await openPage();
  await lay([terminal(1)]);
});
afterEach(() => { page.destroy(); });

const notes = (): readonly string[] => [...root().querySelectorAll('g-themes .note')].map((note) => note.textContent.trim());
const buttons = (): readonly string[] => [...root().querySelectorAll('g-themes .deeds button')].map((button) => button.textContent);
const READY_ONES = Object.values(READY).map(({ name }) => name);

describe('the themes in the settings', () => {
  it('are small windows in their own colours, and the whole window is another one as soon as somebody presses one', async () => {
    await openThemes();
    expect(tiles()).toStrictEqual([...READY_ONES, 'My evening*', 'Make your own']);
    const picture = [...root().querySelectorAll<HTMLElement>('g-theme-picture')].at(-1);
    expect([picture?.style.background, picture?.querySelector<HTMLElement>('.bar')?.style.background]).toStrictEqual(['rgb(28, 23, 36)', 'rgb(106, 74, 140)']);
    await pressThere('Day');
    expect(program.sent).toStrictEqual([{ kind: 'look', theme: { kind: 'ready', id: 'day' } }]);
    await sayThemes({ kind: 'ready', id: 'day' });
    expect(tiles()).toContain('Day*');
  });

  it('say what the agents make of it when the paper turns from dark to light. Nobody has to hear that when none of them runs', async () => {
    await openThemes(USUAL_THEME);
    await sayThemes({ kind: 'ready', id: 'graphite' });
    expect(notes()).toStrictEqual([]);
    await sayThemes({ kind: 'ready', id: 'day' });
    expect(notes()).toStrictEqual(['The agents that run go on as they have begun. Each draws for the new paper when it is started the next time.']);
    await lay([terminal(1, { kind: 'stopped', code: 0, why: null })]);
    expect(notes()).toStrictEqual([]);
  });

  it('say what is wrong with one. The last that could be read is there still, and one that nobody could ever read is no small window', async () => {
    await openThemes(MINE, [ownThemeOf('evening', '{\n"background": "red"}', EVENING), ownThemeOf('noon', '')]);
    expect(tiles().slice(READY_ONES.length)).toStrictEqual(['My evening*', 'Make your own']);
    expect(notes()).toStrictEqual(['Nobody can read evening.json, so it looks as before. Line 2: "background" has to be a colour such as "#e0787a".', 'Nobody can read noon.json. There is nothing in it.']);
  });

  it('say so when the one the person had is not there', async () => {
    await openThemes({ kind: 'own', id: 'night' });
    expect([tiles()[0], notes()]).toStrictEqual(['Gripterm*', ['The theme \u201Cnight\u201D is not here, so the window looks as usual.']]);
  });

  it('are not there before the program has said which there are', async () => {
    find('header button', 'Settings').click();
    await page.whenStable();
    expect([tiles(), find('g-themes h3').textContent]).toStrictEqual([[], 'Theme']);
  });
});

describe('with the one that is chosen', () => {
  it('one from the beginning can only be given away, and one of their own changed and taken away too', async () => {
    await openThemes(USUAL_THEME);
    expect(buttons()).toStrictEqual(['Export\u2026', 'Import\u2026']);
    await sayThemes(MINE);
    expect([buttons(), find('g-themes .deeds b').textContent]).toStrictEqual([['Change\u2026', 'Export\u2026', 'Take it away', 'Import\u2026'], 'My evening']);
  });

  it('the person gives it away as a text or as a file, and hears where that lies', async () => {
    const copied = vi.fn(async (_text: string) => { await Promise.resolve(); });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copied } });
    await openThemes();
    await pressThere('Export');
    expect(wordsIn(find('g-menu'))).toBe('Export \u201CMy evening\u201D Copy for a message Save as a file\u2026');
    const choose = async (words: string): Promise<void> => { find('g-menu button', words).click(); await settles(); };
    await choose('Copy');
    expect(program.questions('theme')).toStrictEqual([{ kind: 'theme', theme: MINE }]);
    program.tell('theme', { path: 'C:\\evening.json', text: EVENING_TEXT });
    await settles();
    expect([copied.mock.calls, notes()]).toStrictEqual([[[EVENING_TEXT]], ['Copied. \u201CImport\u2026\u201D reads it.']]);
    for (const [answer, said] of [[{ path: 'C:\\Desktop\\my-evening.json' }, ['It lies here: C:\\Desktop\\my-evening.json']], [{ path: null }, []], ['Windows did not open its window for folders. Copy it instead.', ['Windows did not open its window for folders. Copy it instead.']]] as const) {
      await pressThere('Export');
      await choose('Save as a file');
      program.tell('give-away', answer);
      await settles();
      expect(notes()).toStrictEqual(said);
    }
    expect(program.questions('give-away').at(-1)).toStrictEqual({ kind: 'give-away', what: MINE });
    copied.mockRejectedValueOnce(new Error('no'));
    await pressThere('Export');
    await choose('Copy');
    program.tell('theme', { path: null, text: 'x' });
    await settles();
    await pressThere('Export');
    await choose('Copy');
    program.tell('theme', 'This theme is not here any more.');
    await settles();
    expect(notes()).toStrictEqual(['This theme is not here any more.']);
  });

  it('with Escape only the menu goes away, and with the next one the settings. The agent hears none of them', async () => {
    await openThemes();
    await pressThere('Export');
    await key('Escape');
    expect([root().querySelector('g-menu'), root().querySelector('g-settings') !== null]).toStrictEqual([null, true]);
    await key('Escape');
    expect(root().querySelector('g-settings')).toBeNull();
  });

  it('the person takes it away, and hears where its file is, or why it stays', async () => {
    await openThemes();
    await pressThere('Take it away');
    expect([program.questions('drop-theme'), find('g-themes .deeds button', 'Take it away').title]).toStrictEqual([[{ kind: 'drop-theme', id: 'evening' }], 'Its file goes to the Recycle Bin']);
    program.tell('drop-theme', 'Another program holds this file. Try again in a moment.');
    await settles();
    expect(notes()).toStrictEqual(['Another program holds this file. Try again in a moment.']);
    await pressThere('Take it away');
    program.tell('drop-theme', {});
    await sayThemes(USUAL_THEME, []);
    expect([tiles()[0], notes()]).toStrictEqual(['Gripterm*', ['\u201CMy evening\u201D is in the Recycle Bin.']]);
  });

  it('a file that nobody can read now is not changed', async () => {
    await openThemes();
    await pressThere('Change');
    program.tell('theme', { path: 'C:\\evening.json', text: '{' });
    await settles();
    expect([notes(), root().querySelector('g-make-theme')]).toStrictEqual([['Nobody can read its file now. Mend that first.'], null]);
    await pressThere('Change');
    program.tell('theme', 'This theme is not here any more.');
    await settles();
    expect(notes()).toStrictEqual(['This theme is not here any more.']);
  });
});
