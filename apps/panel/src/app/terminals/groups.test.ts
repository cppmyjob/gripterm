import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rowsIn } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root, send } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const MAIN = terminal(1, { kind: 'working' }, { group: 1 });
const REVIEW = marked(7, 'asks', { name: 'review', group: 1, openedBy: 'task 1' });
const TEST = terminal(8, { kind: 'background' }, { name: 'test', group: 1 });
const OTHER = terminal(2);

/** The keyboard stays where it is, in the terminal mostly, when the person presses this with the mouse. */
const keepsTheKeyboard = (selector: string): boolean => !find(selector).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

describe('a group in the list', () => {
  it('has one number, that of its first one. The others stand below it in one row each', async () => {
    await lay([MAIN, REVIEW, TEST, OTHER]);
    program.say({ kind: 'words', words: [{ terminal: at(7), words: 'Is the old list still used?' }] });
    await page.whenStable();
    expect(rowsIn(root())).toStrictEqual(['1 task 1 First Agent working now', 'review First Agent asks you now Is the old list still used?', 'test First Agent working now', '2 task 2 First Agent free now']);
    expect([...root().querySelectorAll('g-terminal-list li')].map((row) => row.classList.contains('under'))).toStrictEqual([false, true, true, false]);
    expect(find('g-terminal-list li button', 'review').title).toBe('review (t7)');
  });

  it.each<[string, Partial<TerminalView>]>([
    ['waits for you', { state: { kind: 'waiting', about: 'permission prompt' } }], ['unclear', { state: { kind: 'unclear' } }], ['asked earlier', { reason: { kind: 'asks', isEarlier: true, forMs: 0 } }],
    ['was cut off', { reason: { kind: 'cut-off', isEarlier: true, forMs: 0 } }], ['command cut off', { reason: { kind: 'command-cut-off', isEarlier: true, forMs: 0 } }], ['ended with code 1', { state: { kind: 'stopped', code: 1, why: null } }],
  ])('in one row the word is short, so that the name can be read: %s', async (word, over) => {
    await lay([MAIN, terminal(8, { kind: 'idle' }, { group: 1, name: 'test', ...over })]);
    expect(rowsIn(root())[1]).toBe(`test First Agent ${word} now`);
  });

  it('gets a new one from an agent only when the mouse has come to rest: the next row would slip under it. One from the person is there at once', async () => {
    const mouse = async (what: 'pointerleave' | 'pointermove'): Promise<void> => { find('g-terminal-list').dispatchEvent(new MouseEvent(what)); await page.whenStable(); };
    await lay([MAIN, OTHER]);
    await mouse('pointermove');
    await lay([MAIN, REVIEW, TEST, OTHER]);
    expect(rowsIn(root()).map((row) => row.slice(0, 6))).toStrictEqual(['1 task', 'test F', '2 task']);
    await mouse('pointerleave');
    expect(rowsIn(root())).toHaveLength(4);
    await mouse('pointermove');
    await lay([MAIN, { ...REVIEW, reason: null }, OTHER]);
    expect(rowsIn(root())[1]).toBe('review First Agent free now');
  });
});

describe('Alt with a number', () => {
  const release = (which = 'Alt'): void => { document.dispatchEvent(new KeyboardEvent('keyup', { key: which, bubbles: true })); };

  it('leads to the first of a group, and pressed again while Alt is held to the next one in it, round and round', async () => {
    await lay([OTHER, MAIN, REVIEW, TEST]);
    const fronts: string[] = [];
    for (let time = 0; time < 5; time += 1) { await key('Digit2', ALT); release('2'); fronts.push(inFront()); }
    expect(fronts).toStrictEqual(['task 1', 'review', 'test', 'task 1', 'review']);
    release();
    await key('Digit2', ALT);
    await key('Digit1', ALT);
    await key('Digit1', ALT);
    expect(inFront()).toBe('task 2');
    await key('Digit2', ALT);
    expect(inFront()).toBe('task 1');
  });

  it('leads to the first one again after the person was in another window: there they have let go of Alt', async () => {
    await lay([OTHER, MAIN, REVIEW]);
    await key('Digit2', ALT);
    window.dispatchEvent(new Event('blur'));
    await key('Digit2', ALT);
    expect(inFront()).toBe('task 1');
  });
});

it('the heading says which agent has opened a terminal, and the number that agent knows it by', async () => {
  await lay([MAIN, REVIEW, OTHER]);
  expect(root().querySelector('g-terminal-head .opened')).toBeNull();
  await press('review');
  expect(find('g-terminal-head .opened').textContent).toBe('t7, opened by task 1');
});

describe('those who have finished in a group', () => {
  const SHIFT_ALT = { ...ALT, shiftKey: true };
  const DONE = [{ ...REVIEW, reason: null, canGo: true }, marked(8, 'unseen', { name: 'test', group: 1, canGo: true })] as const;
  /** It stands below the last one of them. */
  const button = (): string | null => root().querySelector('li:has(.name) + .gather')?.textContent.trim() ?? null;

  it('say so in the list. Several are closed with one press below them, and a single one like any other. Elsewhere there are none, and the key is for the agent', async () => {
    await lay([MAIN, ...DONE, OTHER]);
    expect(rowsIn(root()).slice(1)).toStrictEqual(['review First Agent finished now', 'test First Agent not seen yet now', '2 task 2 First Agent free now']);
    expect([button(), find('g-terminal-head').textContent.includes('finished'), keepsTheKeyboard('.gather button')]).toStrictEqual(['Close 2 finished, 1 not seen Alt+Shift+X', false, true]);
    // What the person has seen of them is not worth a word.
    await lay([MAIN, DONE[0], { ...DONE[1], reason: null }, OTHER]);
    expect(button()).toBe('Close 2 finished Alt+Shift+X');
    find('.gather button').click();
    await key('KeyX', SHIFT_ALT);
    await press('New terminal');
    await key('KeyX', SHIFT_ALT);
    // Behind the form nobody sees who that would be.
    expect(program.deeds).toStrictEqual([8, 1].map((number) => ({ kind: 'close-finished', terminal: at(number) })));
    await press('Cancel');
    await lay([MAIN, DONE[0], OTHER]);
    expect(button()).toBeNull();
    await press('task 2');
    program.forget();
    expect(button()).toBeNull();
    await key('KeyX', SHIFT_ALT);
    expect(program.deeds).toMatchObject([{ kind: 'type', terminal: at(2) }]);
    await press('New terminal');
    program.forget();
    await key('KeyX', SHIFT_ALT);
    expect(program.deeds).toStrictEqual([]);
  });

  it('the first of the group comes to the front when the one there goes too', async () => {
    await lay([MAIN, ...DONE, OTHER]);
    await press('test');
    await key('KeyX', SHIFT_ALT);
    expect([inFront(), program.deeds.at(-1)]).toStrictEqual(['task 1', { kind: 'close-finished', terminal: at(8) }]);
    await lay([{ ...DONE[0], name: 'first' }, DONE[1], OTHER]);
    await press('test');
    await key('KeyX', SHIFT_ALT);
    expect(inFront()).toBe('test');
  });

  it('come back together', async () => {
    const leaving = [7, 8, 9].map((number) => ({ address: at(number), name: `task ${number}`, leftMs: 9000, ...(number === 9 ? {} : { together: 7 }) }));
    await lay([MAIN, OTHER], { leaving });
    expect([...root().querySelectorAll('g-leaving-one')].map((one) => one.querySelector('span')?.textContent)).toStrictEqual(['task 9 is closed', '2 terminals are closed']);
    find('g-leaving-one:last-child button').click();
    expect(program.deeds).toStrictEqual([{ kind: 'bring-back', terminal: at(8) }]);
  });
});

describe('what an agent is still to hear of those it has opened', () => {
  const FAILED = { from: 7, answer: 'failed' };
  const news = (): string | null => root().querySelector('g-terminal-head .told')?.textContent.replaceAll('\u00A0', ' ') ?? null;
  const asks = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  const FREE = { ...MAIN, state: { kind: 'idle' } } as const;

  it('stands above its terminal, the first news first. A press takes that away: the person has said it themselves', async () => {
    await lay([{ ...FREE, owed: [FAILED, { from: 8, answer: null }] }, OTHER]);
    expect([news(), keepsTheKeyboard('.told')]).toStrictEqual(['t7 answered: failedt7: failed and 1 more, not told yet', true]);
    find('.told').click();
    expect(program.deeds).toStrictEqual([{ kind: 'drop-owed', terminal: at(1), from: 7 }]);
    await lay([{ ...FREE, owed: [{ from: 8, answer: null }] }, OTHER]);
    expect(news()).toBe('t8 stopped without an answert8: no answer, not told yet');
    await lay([FREE, OTHER]);
    expect(news()).toBeNull();
  });

  it('counts as a message that has not left as long as nobody sees it, and the window does not close without a question', async () => {
    const said = (): string | undefined => root().querySelector('header .unsent')?.textContent;
    await lay([FREE, OTHER]);
    expect([said(), asks()]).toStrictEqual([undefined, false]);
    await lay([{ ...FREE, owed: [FAILED] }, OTHER]);
    expect([said(), asks()]).toStrictEqual([undefined, true]);
    await press('task 2');
    expect(said()).toBe('1 message not sent');
    find('header .unsent').click();
    await page.whenStable();
    expect(inFront()).toBe('task 1');
  });
});

describe('a new terminal below another one', () => {
  const box = (): HTMLInputElement | null => root().querySelector('g-new-terminal input[name=under]');
  const says = (): string | null => box()?.closest('label')?.textContent.trim() ?? null;
  const words = async (text: string): Promise<void> => { const field = find('textarea[name=words]') as HTMLTextAreaElement; field.value = text; field.dispatchEvent(new Event('input', { bubbles: true })); await page.whenStable(); };
  const OPEN = { kind: 'open', name: '', agent: 'first' };

  it('stands there when the person says so, and by itself when they do not. It is the group of the one in front', async () => {
    await lay([OTHER, MAIN, REVIEW]);
    await press('review');
    await press('New terminal');
    expect([says(), box()?.checked]).toStrictEqual(['Under task 1', false]);
    await send();
    box()?.click();
    await send();
    expect(program.deeds).toMatchObject([OPEN]);
    program.answer('no');
    await vi.waitFor(() => { expect((find('button', 'Start') as HTMLButtonElement).disabled).toBe(false); });
    await send();
    expect([program.deeds[0], program.deeds[1]]).toStrictEqual([{ ...OPEN, folder: 'C:\\work\\7' }, { ...OPEN, folder: 'C:\\work\\7', under: at(1) }]);
  });

  it('is meant for the same one when the person comes back to the form, and there is no such place when that has gone', async () => {
    await lay([MAIN, OTHER]);
    await press('New terminal');
    box()?.click();
    await words('go on');
    await press('Cancel');
    await press('task 2');
    await press('New terminal');
    expect([says(), box()?.checked]).toStrictEqual(['Under task 1', true]);
    await lay([OTHER]);
    expect(box()).toBeNull();
    await send();
    expect(program.deeds.at(-1)).toStrictEqual({ ...OPEN, folder: 'C:\\work\\1', words: 'go on' });
  });
});
