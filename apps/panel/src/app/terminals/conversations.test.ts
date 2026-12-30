import type { EarlierView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appears, tell, wordsIn } from '../testing/files-page';
import { find, key, lay, openPage, page, press, program, root, send, write } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { terminal } from '../testing/pretend-connection';

const HOUR = 3_600_000;
const talk = (id: string, called: string, over: Partial<EarlierView> = {}): EarlierView => ({ id, called, note: null, isNamed: true, agoMs: 5 * HOUR, isOpen: false, ...over });
const TALKS = [talk('c1', 'SHOP-101 delivery', { isOpen: true }), talk('c2', 'look at the prices', { isNamed: false }), talk('c3', 'main talk', { agoMs: 72 * HOUR })];
const VISITED = [{ folder: 'C:\\work\\1', agoMs: 60_000 }, { folder: 'C:\\shop\\api', agoMs: 7_200_000 }];

/** The page asks when the person has come to rest, and the program answers. */
async function answers(times: number, conversations: readonly EarlierView[] | string): Promise<void> {
  await vi.waitFor(() => { expect(program.questions('earlier')).toHaveLength(times); }, PATIENTLY);
  await tell('earlier', typeof conversations === 'string' ? conversations : { conversations });
}
beforeEach(async () => {
  await openPage();
  await lay([terminal(1)], { visited: VISITED });
  await press('New terminal');
});
afterEach(() => { page.destroy(); });

const rows = (): readonly string[] => [...root().querySelectorAll('g-conversations li')].map((row) => `${row.querySelector('[aria-selected=true]') === null ? '' : '> '}${wordsIn(row)}`);
const row = (words: string): HTMLElement => find('g-conversations [role=option]', words);
const OPEN = { kind: 'open', name: '', agent: 'first', folder: 'C:\\work\\1' };

describe('the conversations the agent has had in this folder', () => {
  it('stand below the name with the last one first. A new one is chosen already, so whoever only presses Enter gets that', async () => {
    await answers(1, TALKS);
    expect(program.questions('earlier')).toStrictEqual([{ kind: 'earlier', agent: 'first', folder: 'C:\\work\\1' }]);
    expect(find('g-conversations p').textContent).toContain('Conversations in 1');
    expect(rows()).toStrictEqual(['> New conversation', 'SHOP-101 delivery open now', 'look at the prices 5 h', 'main talk 3 d']);
    expect([...root().querySelectorAll('g-conversations .named')].map(wordsIn)).toStrictEqual(['SHOP-101 delivery open now', 'main talk 3 d']);
    await send();
    expect(program.deeds).toStrictEqual([OPEN]);
  });

  it('the arrows go through them while the name is written, there is an end to them, and Enter goes on with the one they have come to', async () => {
    const shows = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    await answers(1, TALKS);
    const chosen: (string | undefined)[] = [];
    for (const code of ['ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']) { await key(code); chosen.push(rows().find((one) => one.startsWith('> '))); }
    expect(chosen).toStrictEqual(['> New conversation', '> SHOP-101 delivery open now', '> look at the prices 5 h', '> main talk 3 d', '> main talk 3 d', '> look at the prices 5 h']);
    // The list has only so much room, and the chosen one is to be seen.
    expect(wordsIn(shows.mock.contexts.at(-1) as Element)).toBe('look at the prices 5 h');
    await send();
    expect(program.deeds).toStrictEqual([{ ...OPEN, conversation: { id: 'c2', called: 'look at the prices' } }]);
    shows.mockRestore();
  });

  it('what is written there leaves those that fit and chooses none of them: Enter begins a new one of that name. The arrows take an old one, and more letters give it back', async () => {
    await answers(1, TALKS);
    await write('name', ' TALK');
    expect(rows()).toStrictEqual(['> New conversation called “TALK”', 'main talk 3 d']);
    expect([...root().querySelectorAll('g-conversations mark')].map((mark) => mark.textContent)).toStrictEqual(['talk']);
    await key('ArrowDown');
    expect(rows()[1]).toBe('> main talk 3 d');
    await write('name', 'talk b');
    expect(rows()).toStrictEqual(['> New conversation called “talk b”']);
    await send();
    expect(program.deeds).toStrictEqual([{ ...OPEN, name: 'talk b' }]);
  });

  it('what the person has noted stands beside it, and finds it too', async () => {
    await answers(1, [talk('c4', 'delivery', { note: 'waits for Ben' }), ...TALKS]);
    expect(rows().slice(1, 3)).toStrictEqual(['delivery waits for Ben 5 h', 'SHOP-101 delivery open now']);
    await write('name', 'for ben');
    expect(rows()).toStrictEqual(['> New conversation called “for ben”', 'delivery waits for Ben 5 h']);
    expect([...root().querySelectorAll('g-conversations mark')].map((mark) => mark.textContent)).toStrictEqual(['', 'for Ben']);
  });

  it('the letters that have found one are not its new name', async () => {
    await answers(1, TALKS);
    await write('name', 'main');
    await key('ArrowDown');
    await send();
    expect(program.deeds).toStrictEqual([{ ...OPEN, conversation: { id: 'c3', called: 'main talk' } }]);
  });

  it('a press takes one, another press the new one again, and two open it at once. The keyboard stays where the person writes', async () => {
    await answers(1, TALKS);
    const held = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    row('main talk').dispatchEvent(held);
    row('main talk').click();
    await page.whenStable();
    expect([held.defaultPrevented, rows()[3]]).toStrictEqual([true, '> main talk 3 d']);
    row('New conversation').click();
    await page.whenStable();
    expect(rows()[0]).toBe('> New conversation');
    row('look at').click();
    row('look at').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await page.whenStable();
    expect(program.deeds).toMatchObject([{ conversation: { id: 'c2' } }]);
    program.answer('It is open somewhere else.');
    await appears('form [role=alert]', 'somewhere else');
    row('New conversation').click();
    row('New conversation').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await page.whenStable();
    expect(program.deeds[1]).toStrictEqual(OPEN);
  });
});

describe('another folder and another agent', () => {
  it('have others: those before are gone at once, and an answer that comes too late is about nobody', async () => {
    await answers(1, TALKS);
    await key('ArrowDown');
    find('g-visited-folders [role=option]', 'api').click();
    await page.whenStable();
    expect(root().querySelector('g-conversations')).toBeNull();
    await vi.waitFor(() => { expect(program.questions('earlier')).toHaveLength(2); }, PATIENTLY);
    find('fieldset input:not(:checked)').click();
    await page.whenStable();
    await tell('earlier', { conversations: TALKS });
    expect(root().querySelector('g-conversations')).toBeNull();
    await answers(3, [talk('d1', 'taxes')]);
    expect(program.questions('earlier').slice(1)).toMatchObject([{ agent: 'first', folder: 'C:\\shop\\api' }, { agent: 'second', folder: 'C:\\shop\\api' }]);
    expect(rows()).toStrictEqual(['> New conversation', 'taxes 5 h']);
  });

  it('nobody is asked while the person is still writing a path', async () => {
    await answers(1, []);
    for (const text of ['D', 'D:', 'D:\\', 'D:\\x']) await write('folder', text);
    await answers(2, TALKS);
    expect(program.questions('earlier').at(-1)).toMatchObject({ folder: 'D:\\x' });
    expect((await appears('g-conversations p')).textContent).toContain('Conversations in x');
  });
});

it.each<[string, readonly EarlierView[] | string]>([['there are none', []], ['nobody can say', 'It is broken.']])('the form is as it was when %s, and a new one can be started', async (_why, told) => {
  await answers(1, told);
  await key('ArrowDown');
  expect(root().querySelector('g-conversations')).toBeNull();
  await send();
  expect(program.deeds).toStrictEqual([OPEN]);
});

it('the arrows go through the list of the field where the keyboard is, and that list says so', async () => {
  await answers(1, TALKS);
  const saysHow = (): readonly boolean[] => ['g-visited-folders', 'g-conversations'].map((list) => root().querySelector(`${list} p kbd`) !== null);
  expect(saysHow()).toStrictEqual([false, true]);
  find('input[name=folder]').focus();
  await key('ArrowDown');
  expect([saysHow(), (find('input[name=folder]') as HTMLInputElement).value]).toStrictEqual([[true, false], 'C:\\shop\\api']);
});
