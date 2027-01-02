import { READY, USUAL_THEME, lookOf } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { find, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';
import { EVENING, EVENING_TEXT, MINE, colour, openThemes, pressThere, sayThemes, settles } from '../testing/themes';

beforeEach(async () => {
  await openPage();
  await lay([terminal(1)]);
});
afterEach(() => { page.destroy(); });

const field = (label: string): HTMLInputElement => find(`g-make-theme [aria-label="${label}"]`) as HTMLInputElement;
const swatch = (name: string): HTMLInputElement => find(`g-make-theme [aria-labelledby="of-${name}"]`) as HTMLInputElement;
/** The mouse goes over the colours, and then somebody takes one. */
async function write(into: HTMLInputElement, value: string, isTaken = true): Promise<void> {
  into.value = value;
  into.dispatchEvent(new Event('input', { bubbles: true }));
  if (isTaken) into.dispatchEvent(new Event('change', { bubbles: true }));
  await settles();
}
const written = (kind: 'add-theme' | 'change-theme'): readonly Readonly<Record<string, unknown>>[] => program.questions(kind).map(({ text }) => JSON.parse(text) as Readonly<Record<string, unknown>>);
const added = async (id = 'my-theme'): Promise<void> => { program.tell('add-theme', { id, taken: null }); await settles(); };

describe('a theme of their own', () => {
  it('begins as a copy of what the window is, and is there as soon as something is chosen', async () => {
    await openThemes(USUAL_THEME, []);
    await pressThere('Make your own');
    expect([document.activeElement, field('Name of the theme').value]).toStrictEqual([field('Name of the theme'), 'My theme']);
    expect(find('g-make-theme p').textContent.trim()).toBe('It began as a copy of \u201CGripterm\u201D. The whole window changes while you choose.');
    expect([swatch('background').value, swatch('calls').value, field('Paper in digits').value]).toStrictEqual(['#10191e', '#ff8877', '#10191e']);
    await write(swatch('background'), '#201020', false);
    expect([colour('base'), written('add-theme')]).toStrictEqual(['#201020', []]);
    await write(swatch('background'), '#301030');
    await added();
    expect([colour('base'), program.questions('add-theme').map(({ called, when }) => [called, when]), written('add-theme')]).toMatchObject(['#301030', [['My theme', 'beside']], [{ name: 'My theme', background: '#301030', red: '#cd3131', window: { bar: '#2e6f8e', calls: '#ff8877' } }]]);
    await write(swatch('bar'), '#703070');
    expect([program.questions('change-theme').map(({ id }) => id), written('change-theme')]).toMatchObject([['my-theme'], [{ background: '#301030', window: { bar: '#703070' } }]]);
  });

  it('has a name that nobody has yet, and what is changed while the program writes goes with the next one', async () => {
    await openThemes(USUAL_THEME, [EVENING, { ...EVENING, id: 'x', theme: { ...READY.day, name: 'My theme' } }]);
    await pressThere('Make your own');
    await write(field('Name of the theme'), 'Night');
    await write(field('Name of the theme'), 'Night two');
    await write(field('Name of the theme'), ' ');
    expect(written('add-theme').map(({ name }) => name)).toStrictEqual(['Night']);
    await added('night');
    expect(written('change-theme').map(({ name }) => name)).toStrictEqual(['Night two']);
  });

  it('is not called like another one: the person hears that at once, and nothing of its colours is lost for it', async () => {
    await openThemes(USUAL_THEME, [EVENING]);
    await pressThere('Make your own');
    await write(field('Name of the theme'), 'my EVENING');
    expect([find('g-make-theme [role=alert]').textContent, written('add-theme')]).toStrictEqual(['Another one is called \u201Cmy EVENING\u201D already.', []]);
    await write(swatch('background'), '#301030');
    await added();
    await write(swatch('bar'), '#703070');
    expect([written('add-theme'), written('change-theme')]).toMatchObject([[{ name: 'My theme', background: '#301030' }], [{ name: 'My theme', window: { bar: '#703070' } }]]);
    await write(field('Name of the theme'), 'Night');
    expect([written('change-theme').length, root().querySelector('g-make-theme [role=alert]')]).toStrictEqual([1, null]);
  });

  it('nothing is written when nothing was chosen, and the window is as it was', async () => {
    await openThemes(MINE);
    await pressThere('Make your own');
    await pressThere('All themes');
    expect([program.sent, colour('base'), root().querySelector('g-make-theme')]).toStrictEqual([[], '#1c1724', null]);
  });

  it('what was chosen a moment ago is not lost when they close the settings, and the window does not blink meanwhile', async () => {
    await openThemes(USUAL_THEME, []);
    await pressThere('Make your own');
    await write(swatch('background'), '#201020', false);
    await key('Escape');
    await settles();
    expect([root().querySelector('g-settings'), written('add-theme').length, colour('base')]).toStrictEqual([null, 1, '#201020']);
    await sayThemes(MINE);
    expect(colour('base')).toBe('#201020');
    await added();
    expect(colour('base')).toBe('#1c1724');
  });
});

describe('the colours', () => {
  beforeEach(async () => {
    await openThemes(MINE);
    await pressThere('Change');
    program.tell('theme', { path: 'C:\\evening.json', text: EVENING_TEXT });
    await settles();
  });
  const status = (): string => find('g-make-theme [role=status]').textContent;

  it('what the file does not say stands there as it follows from the others, and is not written down for that', async () => {
    expect([field('Name of the theme').value, document.activeElement === field('Name of the theme'), swatch('bar').value, swatch('work').value]).toStrictEqual(['My evening', false, '#6a4a8c', lookOf(EVENING.theme ?? READY.day).window.work]);
    await write(swatch('foreground'), '#ffffff');
    expect([program.questions('change-theme')[0]?.id, written('change-theme')]).toStrictEqual(['evening', [{ name: 'My evening', background: '#1c1724', foreground: '#ffffff', window: { bar: '#6a4a8c' } }]]);
  });

  it('can be written in digits, with the sign before them or without. What is no colour is not taken', async () => {
    const digits = field('Paper in digits');
    await write(digits, ' 102030');
    expect([swatch('background').value, digits.value]).toStrictEqual(['#102030', '#102030']);
    await write(digits, 'blue');
    await write(digits, '#1020304f');
    expect([swatch('background').value, digits.value]).toStrictEqual(['#102030', '#102030']);
  });

  it('those of the terminal too, each by its name', async () => {
    await write(field('Bright red'), '#ff0000');
    expect([written('change-theme')[0], field('Black').value]).toMatchObject([{ brightRed: '#ff0000' }, '#1d2a31' === field('Black').value ? '#1d2a31' : '#000000']);
  });

  it('the person hears when everything can be read, and what the window shows a little otherwise when it could not', async () => {
    expect(status()).toBe('\u2713 Everything can be read.');
    await write(swatch('foreground'), '#332c3c');
    expect(status()).toBe('\u201CLetters\u201D is a little lighter or darker in the window than here, so that everything can be read.');
    await write(swatch('work'), '#1c1724');
    expect(status()).toBe('\u201CLetters\u201D and \u201CAt work\u201D are a little lighter or darker in the window than here, so that everything can be read.');
  });

  it('and why something was not written down, until it is', async () => {
    await write(field('Name of the theme'), 'Day two');
    program.tell('change-theme', 'Another one is called \u201CDay two\u201D already.');
    await settles();
    expect(find('g-make-theme [role=alert]').textContent).toBe('Another one is called \u201CDay two\u201D already.');
    await write(field('Name of the theme'), 'Day three');
    program.tell('change-theme', {});
    await settles();
    expect(root().querySelector('g-make-theme [role=alert]')).toBeNull();
  });

  it('Enter in the name is as good as the button', async () => {
    for (const leave of [async () => { await key('Enter'); }, async () => { await pressThere('Done'); }]) {
      if (root().querySelector('g-make-theme') === null) { await pressThere('Change'); program.tell('theme', { path: null, text: EVENING_TEXT }); await settles(); }
      field('Name of the theme').focus();
      await leave();
      expect(root().querySelector('g-make-theme')).toBeNull();
    }
  });
});
