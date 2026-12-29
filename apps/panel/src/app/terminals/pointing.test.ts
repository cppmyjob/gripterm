import type { Link } from '@gripterm/protocol';
import type { ILink } from '@xterm/xterm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addBrowserParts } from '../testing/browser-parts';
import { newTerminal } from './paper';
import { type Pointed, Pointing } from './pointing';

const ON_THE_DISK: Readonly<Record<string, readonly string[]>> = {
  'src/a.ts': ['C:\\shop\\src\\a.ts'], 'b.ts': ['C:\\shop\\b.ts'], 'C:\\my shop\\plan.md': ['C:\\my shop\\plan.md'], 'src/very-long/controller.ts': ['C:\\shop\\src\\very-long\\controller.ts'],
};

let terminal = newTerminal();
let place = document.createElement('div');
let pointing: Pointing;
let over: (Pointed | null)[] = [];
let pressed: (readonly [string, number, number])[] = [];
beforeEach(() => {
  addBrowserParts();
  terminal = newTerminal();
  terminal.resize(40, 12);
  place = document.createElement('div');
  document.body.append(place);
  over = [];
  pressed = [];
  // Only the tests ask here. The library does it when it knows how large a sign is, and that goes by what other tests have left behind.
  vi.spyOn(terminal, 'registerLinkProvider').mockReturnValue({ dispose: () => undefined });
  pointing = new Pointing(terminal, place, {
    find: async (words) => await Promise.resolve(words.map((one) => ON_THE_DISK[one] ?? [])),
    over: (pointed) => { over.push(pointed); },
    pressed: ({ words }, { x, y }) => { pressed.push([words, x, y]); },
  });
  terminal.open(place);
  // Every sign is ten pixels wide and ten high.
  const screen = place.querySelector('.xterm-screen');
  if (screen !== null) vi.spyOn(screen, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 120));
});
afterEach(() => { terminal.dispose(); place.remove(); vi.restoreAllMocks(); });

const settled = async (): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve); }); };
const write = async (text: string): Promise<void> => { await new Promise<void>((resolve) => { terminal.write(text, resolve); }); };
const linksIn = async (row: number): Promise<readonly ILink[]> => await new Promise((resolve) => { pointing.provideLinks(row, (links) => { resolve(links ?? []); }); });
/** From which sign to which one, as somebody counts them, and what was found out about the words. */
async function leadsIn(row: number): Promise<readonly string[]> {
  const said = (await linksIn(row)).map((link) => {
    link.hover?.(new MouseEvent('mousemove'), link.text);
    const { start, end } = link.range;
    const { line = null, files = [], addresses = [] } = over.at(-1) ?? {};
    return `${start.y}:${start.x}-${end.y}:${end.x} ${link.text}${line === null ? '' : ` line ${line}`} -> ${[...files, ...addresses].join(' or ') || '?'}`;
  });
  return said;
}

describe('what leads somewhere', () => {
  it('names of files, with the line after them. Of one that could be longer the one that is on the disk is meant', async () => {
    await write('in src/a.ts:12 and C:\\my shop\\plan.md\r\n(b.ts), and/or v1.2 or other.ts');
    expect(await leadsIn(1)).toStrictEqual(['1:4-1:14 src/a.ts line 12 -> C:\\shop\\src\\a.ts', '1:20-1:37 C:\\my shop\\plan.md -> C:\\my shop\\plan.md']);
    // What only looks like a name is looked for when somebody wants it. Two words with a stroke between them are no name.
    expect(await leadsIn(2)).toStrictEqual(['2:2-2:5 b.ts -> C:\\shop\\b.ts', '2:24-2:31 other.ts -> ?']);
  });

  it('one that is broken into rows is found in each of them, and signs of two columns are counted as two', async () => {
    await write('\u4E2D\u6587 \u{1F642} src/a.ts\r\nAdded src/very-long/\r\n  controller.ts (+1)');
    expect(await leadsIn(1)).toStrictEqual(['1:8-1:15 src/a.ts -> C:\\shop\\src\\a.ts']);
    expect([await leadsIn(2), await leadsIn(3)]).toStrictEqual([['2:7-3:15 src/very-long/controller.ts -> C:\\shop\\src\\very-long\\controller.ts'], ['2:7-3:15 src/very-long/controller.ts -> C:\\shop\\src\\very-long\\controller.ts']]);
  });

  it('an address of the web without what stands around it, also over the edge', async () => {
    await write('see (https://example.com/shop/pull/12?from=a), or http://a.example.');
    expect(await leadsIn(2)).toStrictEqual(['1:6-2:4 https://example.com/shop/pull/12?from=a -> https://example.com/shop/pull/12?from=a', '2:11-2:26 http://a.example -> http://a.example']);
    expect(await leadsIn(1)).toStrictEqual(await leadsIn(2));
  });

  it('the links of a picture, by their words. The same words may lead to several places, and a part of a word to none', async () => {
    const links: readonly Link[] = [{ words: '\u2026\\a.ts', address: 'file:///C:/shop/a.ts' }, { words: '\u2026\\a.ts', address: 'file:///C:/api/a.ts' }, { words: 'the plan', address: 'docs/plan.md' }, { words: 'plan', address: 'x' }];
    pointing.begin(links);
    expect(over).toStrictEqual([null]);
    await write('Update(~\\\u2026\\a.ts) by the plan, the planet');
    expect(await leadsIn(1)).toStrictEqual(['1:21-1:28 the plan -> docs/plan.md', '1:10-1:15 \u2026\\a.ts -> file:///C:/shop/a.ts or file:///C:/api/a.ts']);
  });

  it('there is nothing in an empty row and nothing below the last one', async () => {
    await write('word');
    expect([await leadsIn(1), await leadsIn(3), await leadsIn(99)]).toStrictEqual([[], [], []]);
  });
});

describe('the mouse', () => {
  const click = (held: MouseEventInit = {}): readonly boolean[] => ['mousedown', 'mouseup', 'click'].map((kind) => {
    const event = new MouseEvent(kind, { bubbles: true, cancelable: true, clientX: 30, clientY: 40, ...held });
    let heard = false;
    const agent = (): void => { heard = true; };
    terminal.element?.addEventListener(kind, agent);
    terminal.element?.dispatchEvent(event);
    terminal.element?.removeEventListener(kind, agent);
    return heard;
  });

  it('with Ctrl it goes there, and the agent hears nothing of that. Every other click is for the agent. Both take the keyboard at once: nobody waits for the file with the next words', async () => {
    await write('b.ts');
    const [link] = await linksIn(1);
    link?.hover?.(new MouseEvent('mousemove'), '');
    expect(document.activeElement).not.toBe(terminal.textarea);
    expect([click({ ctrlKey: true }), pressed]).toStrictEqual([[false, false, false], [['b.ts', 30, 40]]]);
    expect(document.activeElement).toBe(terminal.textarea);
    expect([click(), click({ ctrlKey: true, button: 2 }), pressed.length]).toStrictEqual([[true, true, true], [true, true, true], 1]);
    link?.activate(new MouseEvent('click'), '');
    link?.leave?.(new MouseEvent('mousemove'), '');
    click({ ctrlKey: true });
    await settled();
    expect([pressed.length, over.at(-1)]).toStrictEqual([1, null]);
  });

  it('may be quicker than the answer: what is under it is looked for once more', async () => {
    await write('see src/a.ts now');
    for (const clientX of [39, 40, 119, 120]) click({ ctrlKey: true, clientX, clientY: 5 });
    await settled();
    expect(pressed).toStrictEqual([['src/a.ts', 40, 5], ['src/a.ts', 119, 5]]);
  });

  it('may have gone a little further in the row until the answer comes: the library hears of that, and the agent does not', async () => {
    await write('see src/a.ts now');
    const [library, agent]: readonly number[][] = [[], []];
    place.querySelector('.xterm-screen')?.addEventListener('mousemove', (event) => { library?.push((event as MouseEvent).clientX); });
    terminal.element?.addEventListener('mousemove', (event) => { agent?.push(event.clientX); });
    const after = async (clientX: number): Promise<readonly number[] | undefined> => {
      terminal.element?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX, clientY: 5 }));
      await linksIn(1);
      await settled();
      return library?.slice(-2);
    };
    expect([await after(55), await after(4), agent]).toStrictEqual([[45, 55], [14, 4], [55, 4]]);
    place.dispatchEvent(new MouseEvent('mouseleave'));
    const before = library?.length;
    await linksIn(1);
    expect(library).toHaveLength(before ?? 0);
  });

  it('stands where something else is written now: the library forgets what it was told about that row', async () => {
    const heard: string[] = [];
    // As the library does it: it asks about a row it has not been in the last time.
    let row = 0;
    const screen = place.querySelector('.xterm-screen');
    screen?.addEventListener('mousemove', (event) => {
      const now = Math.floor((event as MouseEvent).clientY / 10) + 1;
      if (now !== row) pointing.provideLinks(now, (links) => { heard.push(`row ${now}: ${links?.map(({ text }) => text).join(' ') ?? 'nothing yet'}`); });
      row = now;
    });
    const move = async (clientX: number, clientY = 5): Promise<readonly string[]> => {
      screen?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX, clientY }));
      await settled();
      return heard.splice(0);
    };
    expect(await move(55)).toStrictEqual(['row 1: ']);
    await write('see src/a.ts now');
    expect([await move(65), await move(75)]).toStrictEqual([['row 2: nothing yet', 'row 1: src/a.ts'], []]);
    // The same words of another picture may lead somewhere else.
    pointing.begin([]);
    expect(await move(65)).toStrictEqual(['row 2: nothing yet', 'row 1: src/a.ts']);
    await write('\r\n\r\nb.ts');
    expect([await move(5, 25), await move(5, 45)]).toStrictEqual([['row 3: b.ts'], ['row 5: ']]);
    await write('\r\n\r\nb.ts');
    expect(await move(15, 45)).toStrictEqual(['row 4: nothing yet', 'row 5: b.ts']);
  });

  it('over a link that was written while somebody looked: the library knows the address', () => {
    const { linkHandler } = terminal.options;
    const [event, range] = [new MouseEvent('mousemove'), { start: { x: 1, y: 1 }, end: { x: 2, y: 1 } }];
    linkHandler?.hover?.(event, 'file:///C:/shop/a.ts#L7', range);
    linkHandler?.activate(event, '', range);
    click({ ctrlKey: true });
    expect([over.at(-1)?.addresses, pressed]).toStrictEqual([['file:///C:/shop/a.ts#L7'], [['file:///C:/shop/a.ts#L7', 30, 40]]]);
    linkHandler?.leave?.(event, '', range);
    expect([over.at(-1), linkHandler?.allowNonHttpProtocols]).toStrictEqual([null, true]);
  });
});
