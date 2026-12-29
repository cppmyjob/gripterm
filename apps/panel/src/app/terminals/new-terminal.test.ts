import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wordsIn } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program, root, send, write } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { terminal } from '../testing/pretend-connection';

const VISITED = [{ folder: 'C:\\work\\1', agoMs: 60_000 }, { folder: 'C:\\shop\\api', agoMs: 7_200_000 }, { folder: 'D:\\old\\api', agoMs: null }];

beforeEach(async () => {
  await openPage();
  await lay([terminal(1)], { visited: VISITED });
  await press('New terminal');
});
afterEach(() => { page.destroy(); });

const field = (): HTMLInputElement => find('input[name=folder]') as HTMLInputElement;
const asked = (): readonly { readonly id: string; readonly folder: string }[] => program.sent.flatMap((letter) => (letter.kind === 'browse' ? [letter] : []));
async function choose(folder: string | null, refused: string | null = null, id = asked().at(-1)?.id ?? ''): Promise<void> {
  program.say({ kind: 'browsed', id, folder, refused });
  await page.whenStable();
}

describe('the folders in which terminals were started', () => {
  const rows = (): readonly string[] => [...root().querySelectorAll('g-visited-folders li')].map((row) => `${row.querySelector('[aria-selected=true]') === null ? '' : '> '}${wordsIn(row)}`);
  const row = (words: string): HTMLElement => find('g-visited-folders [role=option]', words);

  it('are offered below, the last one first. The one that is written there is marked, a press takes another one, and Enter starts there', async () => {
    expect(rows()).toStrictEqual(['> 1 C:\\work 1 min ×', 'api C:\\shop 2 h ×', 'api D:\\old ×']);
    row('C:\\shop').click();
    await page.whenStable();
    expect([field().value, rows()[1]]).toStrictEqual(['C:\\shop\\api', '> api C:\\shop 2 h ×']);
    await send();
    expect(program.deeds).toStrictEqual([{ kind: 'open', name: '', agent: 'first', folder: 'C:\\shop\\api' }]);
  });

  it('are gone through with the arrows while the keyboard is in the path, and there is an end to them. The agents have arrows of their own', async () => {
    expect((document.activeElement as HTMLInputElement).name).toBe('name');
    await key('ArrowDown');
    expect(field().value).toBe('C:\\work\\1');
    field().focus();
    const places: string[] = [];
    for (const code of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']) { await key(code); places.push(field().value); }
    expect(places).toStrictEqual(['C:\\shop\\api', 'D:\\old\\api', 'D:\\old\\api', 'C:\\shop\\api']);
    find('input[type=radio]').focus();
    await key('ArrowDown');
    await key('ArrowDown', ALT);
    expect(field().value).toBe('C:\\shop\\api');
    await write('folder', 'nothing like it');
    field().focus();
    await key('ArrowDown');
    expect(field().value).toBe('nothing like it');
  });

  it('are found by a part of the name: Enter starts in the first that fits, or in the one the arrows have come to', async () => {
    await write('folder', 'API');
    expect(rows()).toStrictEqual(['> api C:\\shop 2 h ×', 'api D:\\old ×']);
    expect([...root().querySelectorAll('g-visited-folders mark')].map((mark) => mark.textContent).filter((text) => text !== '')).toStrictEqual(['api', 'api']);
    field().focus();
    await key('ArrowDown');
    expect([field().value, rows().length]).toStrictEqual(['D:\\old\\api', 2]);
    await write('folder', 'api');
    await send();
    expect(program.deeds).toStrictEqual([{ kind: 'open', name: '', agent: 'first', folder: 'C:\\shop\\api' }]);
  });

  it('a path that is written from its beginning is meant as it stands, also when one of them begins like it', async () => {
    await write('folder', 'C:\\shop');
    expect(rows()).toStrictEqual(['api C:\\shop 2 h ×']);
    await send();
    await write('folder', 'nothing like it');
    expect(root().querySelector('g-visited-folders')).toBeNull();
    await key('ArrowDown');
    expect(program.deeds).toMatchObject([{ folder: 'C:\\shop' }]);
  });

  it('two presses start there at once, and the keyboard stays where the person writes', async () => {
    const held = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    row('D:\\old').dispatchEvent(held);
    row('D:\\old').click();
    row('D:\\old').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await page.whenStable();
    expect([held.defaultPrevented, program.deeds]).toStrictEqual([true, [{ kind: 'open', name: '', agent: 'first', folder: 'D:\\old\\api' }]]);
  });

  it('one can be taken off the list, and that chooses nothing', async () => {
    (row('C:\\shop').nextElementSibling as HTMLElement).click();
    await page.whenStable();
    expect([program.deeds, field().value]).toStrictEqual([[{ kind: 'forget-folder', folder: 'C:\\shop\\api' }], 'C:\\work\\1']);
  });
});

describe('the agent', () => {
  const picked = (): readonly string[] => [...root().querySelectorAll('fieldset label')].filter((label) => label.querySelector('input')?.checked === true).map((label) => label.textContent.trim());

  it('is offered from the terminal in front, like the folder, unless it is not on this computer any more. The one in front may be another by the time the person starts', async () => {
    const offered = async (agent: string): Promise<readonly string[]> => {
      await press('Cancel');
      await lay([terminal(1, { kind: 'idle' }, { agent }), terminal(2)]);
      await press('New terminal');
      return picked();
    };
    expect([await offered('gone'), await offered('second')]).toStrictEqual([['First Agent'], ['Second Agent']]);
    await lay([terminal(2)]);
    expect(picked()).toStrictEqual(['Second Agent']);
    await send();
    expect(program.deeds).toMatchObject([{ kind: 'open', agent: 'second' }]);
  });
});

describe('the folder of a new terminal can be chosen in the window of the system', () => {
  it('which opens at the one that is written. The choice takes its place, and Enter starts the terminal there', async () => {
    await write('folder', ' "C:\\work\\shop" ');
    await press('Browse');
    expect(asked()).toMatchObject([{ folder: 'C:\\work\\shop' }]);
    await choose('D:\\other');
    await vi.waitFor(() => { expect(field().value).toBe('D:\\other'); }, PATIENTLY);
    expect(document.activeElement).toBe(field());
    await send();
    expect(program.deeds).toStrictEqual([{ kind: 'open', name: '', agent: 'first', folder: 'D:\\other' }]);
  });

  it('nothing changes when none was chosen', async () => {
    await press('Browse');
    await choose(null);
    expect([field().value, root().querySelector('form [role=alert]')]).toStrictEqual(['C:\\work\\1', null]);
  });

  it('the person hears why it did not open, until they try again', async () => {
    await press('Browse');
    await choose(null, 'Write it here instead.');
    await vi.waitFor(() => { expect(find('form [role=alert]').textContent).toContain('Write it here instead.'); }, PATIENTLY);
    await press('Browse');
    expect(root().querySelector('form [role=alert]')).toBeNull();
  });

  it('pressed twice, the second window counts: the first one was closed by the program', async () => {
    await press('Browse');
    await press('Browse');
    const [first, second] = asked();
    await choose(null, null, first?.id);
    await choose('D:\\second', null, second?.id);
    await vi.waitFor(() => { expect(field().value).toBe('D:\\second'); }, PATIENTLY);
  });

  it('goes with the form: nobody would hear any more what is chosen there', async () => {
    await press('Browse');
    await press('Cancel');
    expect(program.sent.at(-1)).toStrictEqual({ kind: 'unbrowse' });
  });

  it('and nobody is told to close it when it is not there', async () => {
    await press('Cancel');
    await press('New terminal');
    await press('Browse');
    await choose(null);
    await press('Cancel');
    expect(program.sent.filter(({ kind }) => kind === 'unbrowse')).toStrictEqual([]);
  });

  it('and an answer that comes when the form is gone is for nobody', async () => {
    await press('Browse');
    await press('Cancel');
    await press('New terminal');
    await choose('D:\\late');
    expect(field().value).toBe('C:\\work\\1');
  });

  it('without the program there is no window, and the person hears that', async () => {
    await press('Browse');
    program.open.set(false);
    await vi.waitFor(() => { expect(find('form [role=alert]').textContent).toContain('Gripterm does not answer.'); }, PATIENTLY);
    await press('Browse');
    await vi.waitFor(() => { expect(find('form [role=alert]').textContent).toContain('Gripterm does not answer.'); }, PATIENTLY);
    expect(asked()).toHaveLength(1);
  });
});
