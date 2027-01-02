import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DoneView } from '@gripterm/protocol';
import { BLOG, SHOP, cardWith, closedCard, layBoard } from '../testing/board';
import { tell, wordsIn } from '../testing/files-page';
import { ALT, find, inFront, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
/** Half past three in the afternoon, by the clock of the person. */
const NOW = new Date(2027, 0, 13, 15, 30).getTime();
const done = (number: number, agoMs: number, stages: DoneView['stages'] = []): DoneView => ({ address: at(number), name: `SHOP-${number}`, agoMs, stages });
const LATELY = [done(95, 85 * MINUTE, [{ name: 'Plan', ms: 25 * MINUTE, times: 1 }, { name: 'Code', ms: 2 * HOUR + 40 * MINUTE, times: 2 }]), done(93, 5 * HOUR, [{ name: 'Code', ms: 2 * DAY + 5 * HOUR, times: 1 }]), done(88, 22 * HOUR, [{ name: 'PR', ms: 31 * HOUR, times: 1 }]), done(7, 9 * DAY)];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'], now: NOW });
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await layBoard([cardWith(1, 'shop/plan'), cardWith(2), closedCard(9, 'shop/pr')], [{ ...SHOP, done: 12 }, { ...BLOG, done: 0 }]);
  await key('KeyA', ALT);
  program.forget();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const button = (lane: string): HTMLElement | null => root().querySelector(`g-lane[data-lane="${lane}"] header p button`);
const opens = async (lane = 'shop'): Promise<void> => { button(lane)?.click(); await page.whenStable(); };
/** Day by day, as it stands there. */
const list = (): readonly string[] => [...root().querySelectorAll('g-done-list :is(h4, .one, p, .deed, .quiet)')].map(wordsIn);
const one = (name: string): HTMLElement => find('g-done-list .one', name);
const presses = async (any: HTMLElement): Promise<void> => { any.click(); await page.whenStable(); };
const answers = async (all: readonly DoneView[] | string, isMore = false): Promise<void> => { await tell('done', typeof all === 'string' ? all : { done: all, isMore }); };
const does = async (refused: string | null = null, opened: number | null = null): Promise<void> => { program.answer(refused, opened); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const note = (): string | null => { const shown = root().querySelector('g-board .note'); return shown === null ? null : wordsIn(shown); };

describe('a closed card', () => {
  it('goes into the list of what is done by its button, and that is said with a way back. In no workflow there is no such list, and an open terminal is not done', async () => {
    await layBoard([cardWith(1, 'shop/plan'), cardWith(2), closedCard(9, 'shop/pr'), closedCard(8, '')]);
    expect([...root().querySelectorAll<HTMLElement>('g-card')].filter((card) => [...card.querySelectorAll('button')].some((any) => wordsIn(any) === 'Done')).map((card) => card.dataset.card)).toStrictEqual(['9']);
    await presses(find('g-card[data-card="9"] button', 'Done'));
    await layBoard([cardWith(1, 'shop/plan'), cardWith(2)], [{ ...SHOP, done: 1 }], true);
    await does();
    expect([program.deeds, note()]).toStrictEqual([[{ kind: 'is-done', terminal: at(9) }], 'closed 9 is done Undo Alt+Z']);
  });

  it('has that in its menu too, above taking it off the board', async () => {
    await layBoard([closedCard(9, 'shop/pr'), closedCard(8, '')]);
    const last = async (number: number): Promise<readonly string[]> => { await presses(find(`g-card[data-card="${number}"] .move`)); const all = [...root().querySelectorAll('g-menu button')].map(wordsIn); return all.slice(all.findIndex((words) => words.startsWith('Waits for')) + 1); };
    expect([await last(8), await last(9)]).toStrictEqual([['Take it off the board'], ['Done', 'Take it off the board']]);
    await presses(find('g-menu button', 'Done'));
    expect(program.deeds).toStrictEqual([{ kind: 'is-done', terminal: at(9) }]);
  });
});

describe('the list of what is done in a workflow', () => {
  it('opens at the number beside its name, day by day, with how long each took and when it was done. A press says where it was for how long', async () => {
    expect([button('shop')?.textContent, button('blog')?.textContent]).toStrictEqual(['12 done', 'done earlier']);
    await opens();
    expect([program.questions('done'), list()]).toStrictEqual([[{ kind: 'done', workflow: 'shop', behind: null }], []]);
    await answers(LATELY);
    expect(list()).toStrictEqual(['Today', 'SHOP-95 took 3 h 5 min 14:05', 'SHOP-93 took 2 days 10:30', 'Yesterday', 'SHOP-88 took 1 day 17:30', 'Mon, 4 Jan 2027', 'SHOP-7 15:30']);
    expect([one('SHOP-95').title, document.activeElement === one('SHOP-95')]).toStrictEqual(['Plan 25 min \u00B7 Code 2 h 40 min, 2 times', true]);
    await presses(one('SHOP-95'));
    expect(list().slice(0, 6)).toStrictEqual(['Today', 'SHOP-95 took 3 h 5 min 14:05', 'Plan 25 min \u00B7 Code 2 h 40 min, 2 times', 'Open again', 'Take it out of the list', 'SHOP-93 took 2 days 10:30']);
    await presses(one('SHOP-95'));
    expect(list()).toHaveLength(7);
    expect(find('g-done-list').getAttribute('aria-label')).toBe('Done in Shop');
  });

  it('goes away with Escape and with a press anywhere else, and the keyboard is where it was. The arrows go through it', async () => {
    button('shop')?.focus();
    await opens();
    await answers(LATELY);
    for (const code of ['ArrowDown', 'ArrowDown', 'KeyB', 'ArrowUp']) await key(code);
    expect(document.activeElement).toBe(one('SHOP-93'));
    await key('Escape');
    expect([root().querySelector('g-done-list'), document.activeElement === button('shop')]).toStrictEqual([null, true]);
    await opens();
    await answers(LATELY);
    one('SHOP-95').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await page.whenStable();
    expect(root().querySelector('g-done-list')).not.toBeNull();
    find('g-board h2').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await page.whenStable();
    expect(root().querySelector('g-done-list')).toBeNull();
    // And with the board.
    await opens();
    await key('KeyA', ALT);
    await key('KeyA', ALT);
    expect([root().querySelector('g-board') !== null, root().querySelector('g-done-list')]).toStrictEqual([true, null]);
  });

  it('goes on with what was done before that, as far as there is any', async () => {
    await opens('blog');
    await answers([done(60, 40 * DAY)], true);
    expect(list()).toStrictEqual(['Fri, 4 Dec 2026', 'SHOP-60 15:30', 'Earlier']);
    await presses(find('g-done-list .quiet'));
    await answers([done(60, 40 * DAY)], true);
    expect(program.questions('done').map(({ behind }) => behind)).toStrictEqual([null, null, 60]);
    await answers([done(59, 40 * DAY), done(50, 41 * DAY)]);
    expect(list()).toStrictEqual(['Fri, 4 Dec 2026', 'SHOP-60 15:30', 'SHOP-59 15:30', 'Thu, 3 Dec 2026', 'SHOP-50 15:30']);
  });

  it('opens one again: the list goes away, and the person is in its terminal as soon as that is there', async () => {
    await opens();
    await answers(LATELY);
    await presses(one('SHOP-95'));
    await presses(find('g-done-list .deed', 'Open again'));
    expect([root().querySelector('g-done-list'), program.deeds]).toStrictEqual([null, [{ kind: 'open-again', terminal: at(95) }]]);
    await lay([terminal(1), terminal(2), terminal(10, { kind: 'starting' })]);
    await does(null, 10);
    expect([root().querySelector('g-board'), inFront()]).toStrictEqual([null, 'task 10']);
  });

  it('says why one cannot be opened again', async () => {
    await opens();
    await answers(LATELY);
    await presses(one('SHOP-95'));
    await presses(find('g-done-list .deed', 'Open again'));
    await does('The conversation of "SHOP-95" is not there any more: its agent has thrown it away.');
    expect(note()).toBe('The conversation of "SHOP-95" is not there any more: its agent has thrown it away.');
  });

  it('takes one out of it, which can be taken back, and is as it is then', async () => {
    await opens();
    await answers(LATELY);
    await presses(one('SHOP-93'));
    await presses(find('g-done-list .deed', 'Take it out of the list'));
    await layBoard([cardWith(1, 'shop/plan'), cardWith(2)], [{ ...SHOP, done: 11 }], true);
    await does();
    expect([program.deeds, note()]).toStrictEqual([[{ kind: 'drop-done', terminal: at(93) }], 'SHOP-93 is out of the list Undo Alt+Z']);
    await answers(LATELY.filter(({ name }) => name !== 'SHOP-93'));
    expect(list()).toStrictEqual(['Today', 'SHOP-95 took 3 h 5 min 14:05', 'Yesterday', 'SHOP-88 took 1 day 17:30', 'Mon, 4 Jan 2027', 'SHOP-7 15:30']);
    // The last one is gone too.
    await layBoard([cardWith(1, 'shop/plan'), cardWith(2)], [{ ...SHOP, done: 0 }]);
    await answers([]);
    expect(list()).toStrictEqual(['Nothing is done here.']);
  });

  it('belongs to the workflow that was asked for the last: an answer that comes late is for nobody', async () => {
    await opens();
    await key('Escape');
    await answers(LATELY);
    await opens('blog');
    expect(list()).toStrictEqual([]);
  });

  it('says so when the program does not answer, and is gone with its workflow', async () => {
    await opens();
    await answers('Gripterm is closing.');
    expect(list()).toStrictEqual(['Gripterm is closing.']);
    await layBoard([cardWith(1), cardWith(2)], [BLOG]);
    expect(root().querySelector('g-done-list')).toBeNull();
  });
});
