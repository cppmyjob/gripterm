import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { find, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';
import { EVENING_TEXT, openThemes, pressThere, settles } from '../testing/themes';

beforeEach(async () => {
  await openPage();
  await lay([terminal(1)]);
  await openThemes();
});
afterEach(() => { page.destroy(); });

const isOpen = (): boolean => root().querySelector('g-bring-themes') !== null;
const field = (): HTMLTextAreaElement => find('g-bring-themes textarea') as HTMLTextAreaElement;
async function paste(text: string): Promise<void> {
  field().value = text;
  field().dispatchEvent(new Event('input', { bubbles: true }));
  await settles();
}
const asked = (): readonly unknown[] => program.questions('add-theme').map(({ text, called, when }) => [text, called, when ?? null]);
/** The program answers the last question: it has taken the theme, or there is one of its name. */
async function taken(name: string | null = null): Promise<void> {
  program.tell('add-theme', { id: name === null ? 'x' : null, taken: name });
  await settles();
}
const left = (): readonly string[] => [...root().querySelectorAll('g-bring-themes [role=alert]')].map((one) => (one.children.length === 0 ? one.textContent : [...one.children].map((part) => part.textContent.trim()).join(' ')));
const fileOf = (name: string, text: string): File => new File([text], name);
async function choose(...files: readonly File[]): Promise<void> {
  const chooser = find('g-bring-themes input[type=file]') as HTMLInputElement;
  Object.defineProperty(chooser, 'files', { configurable: true, value: files });
  chooser.dispatchEvent(new Event('change', { bubbles: true }));
  await settles();
  await settles();
}

describe('a theme that somebody has given to the person', () => {
  it('is theirs as soon as they have pasted it. What nobody can read stays in the field, with the line in which it is wrong', async () => {
    await pressThere('Import');
    expect(document.activeElement).toBe(field());
    await paste('{\n"background":"#000"\n"foreground":"#fff"}');
    expect([left(), asked()]).toStrictEqual([['Line 3: A comma is missing before this, or a bracket is.'], []]);
    await paste(' ');
    expect(left()).toStrictEqual([]);
    await paste(EVENING_TEXT);
    expect([asked(), field().value, isOpen()]).toStrictEqual([[[EVENING_TEXT, 'My theme', null]], '', true]);
    await taken();
    expect(isOpen()).toBe(false);
  });

  it('does not take the place of another one of its name before they have said so, or stands beside it', async () => {
    for (const [words, when] of [['Replace it', 'replace'], ['Keep both', 'beside']] as const) {
      program.forget();
      await pressThere('Import');
      await paste(EVENING_TEXT);
      await taken('My evening');
      expect(left()).toStrictEqual(['You have a theme \u201CMy evening\u201D already. Replace it Keep both']);
      await pressThere(words);
      expect([asked().at(-1), left()]).toStrictEqual([[EVENING_TEXT, 'My theme', when], []]);
      await taken();
      expect(isOpen()).toBe(false);
    }
  });

  it('can be given up', async () => {
    await pressThere('Import');
    await pressThere('Cancel');
    expect([isOpen(), asked()]).toStrictEqual([false, []]);
  });
});

describe('files with themes', () => {
  it('are taken one after the other, and it is said of each that is not taken why', async () => {
    await pressThere('Import');
    await choose(fileOf('noon.json', '{"a":1}'), fileOf('picture.png', '\u0000'), fileOf('.json', EVENING_TEXT), fileOf('large.json', ' '.repeat(300_001)));
    expect(asked()).toStrictEqual([['{"a":1}', 'noon', null]]);
    program.tell('add-theme', '"background" is missing.');
    await settles();
    await settles();
    expect(asked().at(-1)).toStrictEqual([EVENING_TEXT, 'My theme', null]);
    await taken();
    await settles();
    expect(left()).toStrictEqual(['noon "background" is missing.', 'picture.png Nobody can read this as a text.', 'large.json This file is too large for a theme.']);
  });

  it('are chosen in a window of the browser, which the button opens', async () => {
    await pressThere('Import');
    const opens = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    await pressThere('Choose files');
    expect(opens.mock.instances).toStrictEqual([find('g-bring-themes input[type=file]')]);
    opens.mockRestore();
  });

  it('can be let go anywhere on the themes', async () => {
    const over = (kind: string, files: readonly File[]): DragEvent => {
      const event = Object.assign(new Event(kind, { bubbles: true, cancelable: true }), { dataTransfer: { types: files.length === 0 ? ['text/plain'] : ['Files'], files } }) as unknown as DragEvent;
      find('g-themes').dispatchEvent(event);
      return event;
    };
    const given = [fileOf('noon.json', EVENING_TEXT)];
    expect([over('dragover', []).defaultPrevented, over('drop', []).defaultPrevented, over('dragover', given).defaultPrevented]).toStrictEqual([true, true, true]);
    await page.whenStable();
    expect(find('g-themes').classList).toContain('over');
    over('dragleave', given);
    await page.whenStable();
    expect(find('g-themes').classList).not.toContain('over');
    over('dragover', given);
    over('drop', given);
    await settles();
    await settles();
    expect([isOpen(), asked(), find('g-themes').classList.contains('over')]).toStrictEqual([true, [[EVENING_TEXT, 'noon', null]], false]);
    await taken();
    expect(isOpen()).toBe(false);
  });
});
