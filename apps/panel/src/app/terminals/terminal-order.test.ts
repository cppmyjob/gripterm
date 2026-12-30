import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recent } from '../testing/files';
import { withFiles } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const HEIGHT = 50;
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });

/** Rows of the list with a place on the screen, one under the other. */
function rows(): readonly HTMLElement[] {
  const all = [...root().querySelectorAll<HTMLElement>('g-terminal-list li')];
  for (const [place, row] of all.entries()) vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100 + place * HEIGHT, 300, HEIGHT));
  return all;
}

/** What the browser says while somebody drags. The pretend one has no such event of its own. */
async function drag(kind: 'dragend' | 'dragover' | 'dragstart' | 'drop', over: Element, y = 0): Promise<{ readonly prevented: boolean; readonly effect: string }> {
  const carried = { dropEffect: 'copy', effectAllowed: 'all', setData: vi.fn() };
  const event = Object.assign(new MouseEvent(kind, { bubbles: true, cancelable: true, clientY: y }), { dataTransfer: carried });
  over.dispatchEvent(event);
  await page.whenStable();
  return { prevented: event.defaultPrevented, effect: carried.dropEffect };
}

/** Which row has the line above it or under it, that says where the terminal goes. */
const line = (): string => [...root().querySelectorAll('g-terminal-list li')].map((row) => (row.classList.contains('gap') ? '^' : row.classList.contains('gap-after') ? '_' : '.')).join('');

beforeEach(async () => {
  await openPage();
  await lay([terminal(1), terminal(2), terminal(3)]);
  program.forget();
});
afterEach(() => { page.destroy(); });

describe('a terminal is dragged to another place', () => {
  it('a line says where it goes, and the program is told when it is let go', async () => {
    const [first, , third] = rows();
    if (first === undefined || third === undefined) throw new Error('no rows');
    await drag('dragstart', third);
    expect(third.classList.contains('lifted')).toBe(true);
    expect(await drag('dragover', first, 110)).toStrictEqual({ prevented: true, effect: 'move' });
    expect(line()).toBe('^..');
    await drag('dragover', first, 130);
    expect(line()).toBe('.^.');
    await drag('drop', first, 130);
    await drag('dragend', third);
    expect(program.deeds).toStrictEqual([{ kind: 'move', terminal: at(3), before: at(2) }]);
    expect([line(), third.classList.contains('lifted')]).toStrictEqual(['...', false]);
  });

  it('under the last one is the end of the list', async () => {
    const [first] = rows();
    if (first === undefined) throw new Error('no rows');
    await drag('dragstart', first);
    await drag('dragover', root().querySelector('g-terminal-list .new') ?? first, 400);
    expect(line()).toBe('.._');
    await drag('drop', first, 400);
    expect(program.deeds).toStrictEqual([{ kind: 'move', terminal: at(1), before: null }]);
  });

  it('let go where it was it stays, and so it does when the person thinks better of it', async () => {
    const [, second] = rows();
    if (second === undefined) throw new Error('no rows');
    await drag('dragstart', second);
    expect(second.classList.contains('lifted')).toBe(true);
    for (const y of [140, 190]) {
      await drag('dragover', second, y);
      expect(line()).toBe('...');
    }
    await drag('drop', second, 190);
    await drag('dragstart', second);
    await drag('dragover', second, 110);
    await drag('dragend', second);
    expect(line()).toBe('...');
    expect(program.deeds).toStrictEqual([]);
  });

  it.each(['drop', 'dragend'] as const)('then the person goes on writing to the terminal in front, although the press on the list has taken the keyboard, and also from among the files: %s', async (end) => {
    await withFiles(recent('a.ts'));
    for (const from of ['g-terminal-list li button', 'g-file-row button']) {
      const [first, , third] = rows();
      if (first === undefined || third === undefined) throw new Error('no rows');
      find(from).focus();
      expect(inTheTerminal()).toBe(false);
      await drag('dragstart', third);
      await drag('dragover', first, 110);
      await drag(end, end === 'drop' ? first : third, 110);
      expect(inTheTerminal()).toBe(true);
    }
  });

  it('something else that is dragged over the window is not taken, neither here nor over a terminal', async () => {
    const [first] = rows();
    if (first === undefined) throw new Error('no rows');
    expect(await drag('dragover', first, 110)).toStrictEqual({ prevented: true, effect: 'none' });
    await drag('drop', first, 110);
    expect([line(), program.deeds]).toStrictEqual(['...', []]);
  });
});

describe('a group', () => {
  beforeEach(async () => { await lay([...[1, 4, 5].map((number) => terminal(number, { kind: 'idle' }, { group: 1 })), terminal(2)]); });
  const row = (place: number): HTMLElement => { const found = rows()[place]; if (found === undefined) throw new Error('no such row'); return found; };
  const lifted = (): readonly boolean[] => [...root().querySelectorAll('g-terminal-list li')].map((one) => one.classList.contains('lifted'));

  it('goes along with its first one, and to a place between the groups', async () => {
    await drag('dragstart', row(0));
    expect(lifted()).toStrictEqual([true, true, true, false]);
    await drag('dragover', row(3), 290);
    expect(line()).toBe('..._');
    await drag('drop', row(3), 290);
    await drag('dragstart', row(3));
    await drag('dragover', row(1), 160);
    expect(line()).toBe('^...');
    await drag('drop', row(1), 160);
    expect(program.deeds).toStrictEqual([{ kind: 'move', terminal: at(1), before: null }, { kind: 'move', terminal: at(2), before: at(1) }]);
  });

  it('nobody goes out of it, or above its first one', async () => {
    await drag('dragstart', row(2));
    expect(lifted()).toStrictEqual([false, false, true, false]);
    for (const y of [110, 290]) expect([(await drag('dragover', row(0), y)).effect, line()]).toStrictEqual(['none', '....']);
    await drag('drop', row(0), 290);
    await drag('dragstart', row(1));
    await drag('dragover', row(2), 240);
    expect(line()).toBe('...^');
    await drag('drop', row(2), 240);
    expect(program.deeds).toStrictEqual([{ kind: 'move', terminal: at(4), before: at(2) }]);
  });
});

describe('without a mouse', () => {
  it('the terminal in front goes a step up or down, and typing goes on in it', async () => {
    await key('Digit2', ALT);
    await key('PageUp', ALT);
    await key('PageDown', ALT);
    expect(program.deeds).toStrictEqual([{ kind: 'move', terminal: at(2), before: at(1) }, { kind: 'move', terminal: at(2), before: null }]);
    expect(inTheTerminal()).toBe(true);
  });

  it('at the end of the list there is no step', async () => {
    await key('PageUp', ALT);
    expect(program.deeds).toStrictEqual([]);
  });
});
