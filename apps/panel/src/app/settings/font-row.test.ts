import { USUAL_SETTINGS } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { find, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

/** A computer with these fonts. Of the last one each letter has a width of its own. */
const HERE = ['Consolas', 'Hack', 'My own', 'Georgia'];
beforeEach(async () => {
  await openPage();
  await lay([terminal(1)]);
  const drawing = {
    font: '',
    measureText: (words: string): object => {
      const [, font = '', behind = ''] = /^72px "(.*)", (.*)$/u.exec(drawing.font) ?? [];
      if (!HERE.includes(font)) return { width: behind === 'serif' ? 400 : 500 };
      return { width: font === 'Georgia' && words.startsWith('i') ? 100 : 300 };
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawing as unknown as CanvasRenderingContext2D);
});
afterEach(() => {
  page.destroy();
  vi.restoreAllMocks();
});

async function open(font?: string): Promise<void> {
  program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, font } });
  await press('Settings');
  program.forget();
}
const list = (): HTMLSelectElement => find('g-font-row select') as HTMLSelectElement;
const fonts = (): readonly string[] => [...list().options].map((option) => `${option.textContent}${option.selected ? '*' : ''}`);
const said = (): string | null => root().querySelector('g-font-row p')?.textContent ?? null;
async function choose(font: string): Promise<void> {
  list().value = font;
  list().dispatchEvent(new Event('change', { bubbles: true }));
  await page.whenStable();
}
async function call(font: string): Promise<void> {
  (find('g-font-row input') as HTMLInputElement).value = font;
  find('g-font-row button').click();
  await page.whenStable();
}

it('the fonts of this computer stand in a list, and the one that is chosen goes to the program. For the usual one nothing has to be remembered', async () => {
  await open();
  expect([fonts(), said()]).toStrictEqual([['Consolas*', 'Hack', 'Another one\u2026'], null]);
  await choose('Hack');
  await choose('Consolas');
  expect(program.sent).toStrictEqual([{ kind: 'look', font: 'Hack' }, { kind: 'look', font: null }]);
});

it('another one is called by its name. It is said why it cannot be taken, and the one before stays', async () => {
  await open('Hack');
  await choose('');
  expect(document.activeElement).toBe(find('g-font-row input'));
  await call('Fira');
  expect(said()).toBe('There is no font \u201CFira\u201D on this computer.');
  await call(' "Georgia" ');
  expect([said(), program.sent]).toStrictEqual(['The letters of \u201CGeorgia\u201D are not all as wide as each other, and a terminal needs that.', []]);
  const field = find('g-font-row input') as HTMLInputElement;
  field.value = "'My own'";
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  await page.whenStable();
  expect([said(), program.sent]).toStrictEqual([null, [{ kind: 'look', font: 'My own' }]]);
  program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, font: 'My own' } });
  await page.whenStable();
  expect(fonts()).toStrictEqual(['My own*', 'Consolas', 'Hack', 'Another one\u2026']);
  await choose('');
  await call('');
  expect([fonts()[0], program.sent.length]).toStrictEqual(['My own*', 1]);
});

it('says so when the one that was chosen is not on this computer', async () => {
  await open('Fira');
  expect([fonts()[0], said()]).toStrictEqual(['Fira*', 'There is no font \u201CFira\u201D on this computer. The text stands in Consolas.']);
});
