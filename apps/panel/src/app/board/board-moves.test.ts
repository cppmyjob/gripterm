import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOP, allStandAt, cardWith, cells, closedCard, layBoard, standsAt } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const spot = (stage: string, workflow = 'shop'): object => ({ workflow, stage });
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1), terminal(2), terminal(3, { kind: 'working' })]);
  await layBoard([cardWith(1, 'shop/plan'), cardWith(2, 'shop/plan'), cardWith(3), closedCard(9, 'shop/code')]);
  await key('KeyA', ALT);
  program.forget();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const title = (number: number): HTMLElement => find(`g-card[data-card="${number}"] .title`);
const menu = (): readonly string[] => [...root().querySelectorAll('g-menu button')].map((one) => `${wordsIn(one)}${one.ariaDisabled === 'true' ? ' (off)' : ''}`);
const note = (): string | null => { const one = root().querySelector('g-board .note'); return one === null ? null : wordsIn(one); };
/** The program has done what it was asked for. */
const answers = async (refused: string | null = null): Promise<void> => { program.answer(refused); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const choose = async (words: string): Promise<void> => { const line = find('g-menu button', words); line.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); line.click(); await page.whenStable(); };
const passes = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); await page.whenStable(); };

describe('the menu of a card', () => {
  it('has the stages with their numbers, the other workflows, and what else can be done. The card is there at once, and it is said with a way back', async () => {
    find('g-card[data-card="1"] .move').click();
    await page.whenStable();
    expect([find('g-menu p').textContent, menu()]).toStrictEqual(['task 1 → Shop', ['Plan 1 it is here (off)', 'Code 2', 'Review 3', 'PR 4', 'Blog another workflow', 'Waits for…', 'In no workflow', 'Close the terminal Alt+X']]);
    expect(document.activeElement?.textContent).toContain('Code');
    await choose('Review');
    expect([cells(root()), program.deeds, note()]).toStrictEqual([['shop/plan: 2', 'shop/code: 9*', 'shop/review: 1', '-: 3'], [{ kind: 'place', terminal: at(1), at: spot('review') }], null]);
    await layBoard([cardWith(1, 'shop/review'), cardWith(2, 'shop/plan'), cardWith(3), closedCard(9, 'shop/code')], undefined, true);
    await answers();
    expect([note(), document.activeElement === title(1)]).toStrictEqual(['task 1 is at “Review” Undo Alt+Z', true]);
    await passes(11_000);
    expect(note()).toBeNull();
  });

  it('opens with M, and a number chooses. In another workflow there are its stages', async () => {
    title(3).focus();
    await key('KeyM');
    expect(find('g-menu p').textContent).toBe('task 3 → Shop');
    await choose('Blog');
    expect([find('g-menu p').textContent, menu().slice(0, 3), document.activeElement?.textContent]).toStrictEqual(['task 3 → Blog', ['Draft 1', 'Publish 2', 'Shop another workflow'], '1Draft']);
    await key('Digit2');
    expect(program.deeds).toStrictEqual([{ kind: 'place', terminal: at(3), at: spot('publish', 'blog') }]);
  });

  it('opened with the mouse and put away with Escape it leaves the keyboard with the card, so the arrows go on from there', async () => {
    find('g-card[data-card="3"] .move').click();
    await page.whenStable();
    (document.activeElement as HTMLElement).blur();
    await key('Escape');
    find('g-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await page.whenStable();
    expect([root().querySelector('g-menu'), document.activeElement === title(3)]).toStrictEqual([null, true]);
  });

  it('the second press of a double click on its button chooses nothing, wherever the menu has come to lie', async () => {
    find('g-card[data-card="1"] .move').click();
    await page.whenStable();
    find('g-menu button', 'Review').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
    await page.whenStable();
    expect([menu().length, program.deeds]).toStrictEqual([8, []]);
  });

  it('is gone through with the arrows, and Escape, Tab or a press somewhere else shuts it. That press leads nowhere', async () => {
    title(1).focus();
    await key('KeyM');
    await key('ArrowDown');
    await key('ArrowUp');
    await key('ArrowUp');
    expect(document.activeElement?.textContent).toContain('Plan');
    // What is so already cannot be chosen, and other keys mean nothing.
    await key('Digit1');
    (document.activeElement as HTMLElement).click();
    await key('KeyQ');
    expect(menu().length).toBe(8);
    await key('Escape');
    expect([menu(), document.activeElement === title(1), program.deeds]).toStrictEqual([[], true, []]);
    await key('KeyM');
    await key('Tab');
    await key('KeyM');
    const card = find('g-card[data-card="2"]');
    card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await page.whenStable();
    expect([menu(), root().querySelector('g-board') !== null]).toStrictEqual([[], true]);
  });

  it('opened with the other button of the mouse it is shut by a press on its own card, and that leads nowhere', async () => {
    const card = find('g-card[data-card="2"]');
    card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2 }));
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await page.whenStable();
    expect(menu().length).toBe(8);
    card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await page.whenStable();
    expect([menu(), root().querySelector('g-board') !== null]).toStrictEqual([[], true]);
  });

  it('is gone when a key has led away, and so is the question before a closing', async () => {
    title(3).focus();
    await key('KeyX', ALT);
    await key('KeyM');
    await key('Digit1', ALT);
    await key('KeyA', ALT);
    expect([menu(), root().querySelector('g-board [role=alertdialog]')]).toStrictEqual([[], null]);
  });

  it('of a closed card has no terminal to close, and takes the card off the board', async () => {
    find('g-card[data-card="9"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await page.whenStable();
    expect(menu().slice(-3)).toStrictEqual(['Waits for…', 'Done', 'Take it off the board']);
    await choose('Take it off');
    expect(program.deeds).toStrictEqual([{ kind: 'take-off', terminal: at(9) }]);
    await layBoard([]);
    await answers();
    expect(note()).toBe('closed 9 is off the board Undo Alt+Z');
  });

  it('stands below its button, above it where there is no room, and inside of the window. With larger buttons the points count less', async () => {
    const button = find('g-card[data-card="1"] .move');
    const places: string[] = [];
    Object.defineProperties(document.documentElement, { clientHeight: { configurable: true, value: 800 }, clientWidth: { configurable: true, value: 1000 } });
    const asBefore = allStandAt((one) => (one.role === 'menu' ? { width: 240, height: 300 } : { x: 10, y: 10, width: 10, height: 10 }));
    for (const box of [[100, 100, 60, 20], [900, 700, 60, 20], [900, 200, 60, 700]] as const) {
      standsAt(button, box);
      button.click();
      await page.whenStable();
      const { left, top } = find('g-menu').style;
      places.push(`${left} ${top}`);
      await key('Escape');
    }
    asBefore();
    expect(places).toStrictEqual(['100px 124px', '752px 396px', '752px 492px']);
  });
});

describe('with the keys', () => {
  /** Four of them: two in a row, one below the first, one far away. */
  const PLACES = { 1: [0, 0, 100, 50], 2: [110, 0, 100, 50], 9: [0, 100, 100, 50], 3: [0, 400, 100, 50] } as const;
  beforeEach(() => { for (const [number, place] of Object.entries(PLACES)) standsAt(find(`g-card[data-card="${number}"]`), place); });
  const chosen = (): string | undefined => document.activeElement?.closest<HTMLElement>('g-card')?.dataset.card;

  it('an arrow goes to the nearest card on its way, from nowhere to the first', async () => {
    const been: (string | undefined)[] = [];
    find('g-board').focus();
    for (const code of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft']) { await key(code); been.push(chosen()); }
    expect(been).toStrictEqual(['2', '2', '9', '1', '9', '3', '3', '3']);
    expect(program.deeds).toStrictEqual([]);
  });

  it('with Shift it carries the card, and only where Shift is let go counts', async () => {
    title(1).focus();
    for (const code of ['ArrowDown', 'ArrowDown', 'ArrowLeft']) await key(code, { shiftKey: true });
    expect([cells(root())[2], program.deeds, chosen()]).toStrictEqual(['shop/review: 1', [], '1']);
    document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
    await page.whenStable();
    expect(program.deeds).toStrictEqual([{ kind: 'place', terminal: at(1), at: spot('review') }]);
  });

  it('there and back again is no way, before the first stage there is none, and in no workflow there is nowhere to go', async () => {
    title(1).focus();
    for (const code of ['ArrowUp', 'ArrowDown', 'ArrowUp']) await key(code, { shiftKey: true });
    document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
    title(3).focus();
    await key('ArrowDown', { shiftKey: true });
    document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
    await page.whenStable();
    expect([program.deeds, cells(root())]).toStrictEqual([[], ['shop/plan: 1 2', 'shop/code: 9*', '-: 3']]);
  });

  it('whoever leaves the board in the middle of it has let go too', async () => {
    title(1).focus();
    await key('ArrowDown', { shiftKey: true });
    await key('Digit2', ALT);
    expect([root().querySelector('g-board'), program.deeds]).toStrictEqual([null, [{ kind: 'place', terminal: at(1), at: spot('code') }]]);
  });

  it('whoever goes to another window in the middle of it has let go', async () => {
    title(1).focus();
    await key('ArrowDown', { shiftKey: true });
    const here = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    document.activeElement?.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    here.mockRestore();
    expect(program.deeds).toStrictEqual([{ kind: 'place', terminal: at(1), at: spot('code') }]);
  });

  it('in a field or on another button the arrows are theirs, and so is a key that is held with another one', async () => {
    title(1).focus();
    await key('ArrowDown', { ctrlKey: true });
    await key('KeyM', { shiftKey: true });
    find('g-card[data-card="1"] .move').focus();
    await key('ArrowDown');
    expect([document.activeElement?.className, menu(), cells(root())[0]]).toStrictEqual(['move', [], 'shop/plan: 1 2']);
  });
});

describe('taking back', () => {
  it('is the button beside what was said, and Alt with Z, also when nothing is said any more. What cannot be had back says why', async () => {
    find('g-card[data-card="1"] .move').click();
    await page.whenStable();
    await choose('In no workflow');
    await answers();
    expect(note()).toBe('task 1 is in no workflow Undo Alt+Z');
    // The mouse does not take the keyboard away from the card.
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    find('.note button').dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    await press('Undo');
    expect(program.deeds.at(-1)).toStrictEqual({ kind: 'undo' });
    await answers();
    expect(note()).toBeNull();
    await key('KeyZ', ALT);
    expect(program.deeds.filter((deed) => (deed as { kind: string }).kind === 'undo').length).toBe(2);
    await answers('"task 1" has moved since, so it stays where it is.');
    expect([note(), root().querySelector('.note button')]).toStrictEqual(['"task 1" has moved since, so it stays where it is.', null]);
  });

  it('what a program that is not there does not answer is said too, and the card is where it was', async () => {
    program.open.set(false);
    find('g-card[data-card="1"] .move').click();
    await page.whenStable();
    await choose('Code');
    await page.whenStable();
    expect([note(), cells(root())[0]]).toStrictEqual(['Gripterm does not answer.', 'shop/plan: 1 2']);
  });
});

describe('closing the terminal of a card', () => {
  it('a free one goes at once, and its card stays. One that was nowhere leaves none', async () => {
    title(1).focus();
    await key('KeyX', ALT);
    expect(program.deeds).toStrictEqual([{ kind: 'let-go', terminal: at(1) }]);
    await layBoard([closedCard(1, 'shop/plan'), cardWith(2, 'shop/pr'), cardWith(3)]);
    await lay([terminal(2), terminal(3, { kind: 'working' })]);
    await answers();
    expect(note()).toBe('task 1 is closed. Its card stays Undo Alt+Z');
    title(2).focus();
    await key('KeyX', ALT);
    await layBoard([closedCard(1, 'shop/plan'), cardWith(3)]);
    await lay([terminal(3, { kind: 'working' })]);
    await answers();
    expect(note()).toBe('task 2 is closed Undo Alt+Z');
    // It had the keyboard, and nobody has it now. The arrows go on all the same.
    expect(document.activeElement).toBe(document.body);
    await key('ArrowDown');
    expect(document.activeElement?.closest('g-card')).not.toBeNull();
  });

  it('its menu does the same', async () => {
    find('g-card[data-card="1"] .move').click();
    await page.whenStable();
    await choose('Close the terminal');
    expect(program.deeds).toStrictEqual([{ kind: 'let-go', terminal: at(1) }]);
  });

  it('a busy one is asked about at its card. Escape and Keep it leave it alone, and the keyboard is on the card again', async () => {
    title(3).focus();
    await key('KeyX', ALT);
    expect([wordsIn(find('g-board [role=alertdialog]')), document.activeElement?.textContent, program.deeds]).toStrictEqual(['It is in the middle of something: working. What it does now is lost. Close it Keep it', 'Close it', []]);
    await key('Escape');
    expect([root().querySelector('g-board [role=alertdialog]'), document.activeElement === title(3)]).toStrictEqual([null, true]);
    await key('KeyX', ALT);
    await press('Keep it');
    expect(root().querySelector('g-board [role=alertdialog]')).toBeNull();
    await key('KeyX', ALT);
    await press('Close it');
    expect(program.deeds).toStrictEqual([{ kind: 'close', terminal: at(3) }]);
    await layBoard([]);
    await lay([terminal(1), terminal(2)]);
    await answers();
    expect(note()).toBe('task 3 is closed Undo Alt+Z');
  });

  it('may have become free while they read that, and may be gone when they answer', async () => {
    title(3).focus();
    await key('KeyX', ALT);
    await lay([terminal(1), terminal(2), terminal(3)]);
    expect(wordsIn(find('g-board [role=alertdialog] p'))).toBe('It is not busy any more, so nothing is lost.');
    await press('Close it');
    expect(program.deeds).toStrictEqual([{ kind: 'let-go', terminal: at(3) }]);
  });

  it('a closed card has no terminal to close, and without an outlined card the key does nothing', async () => {
    title(9).focus();
    await key('KeyX', ALT);
    await key('Escape');
    expect(program.deeds).toStrictEqual([]);
  });

  it('one that closes by itself is told of above, and that has no key: it was no step of the person', async () => {
    const leaving = [{ address: at(5), name: 'the test', leftMs: 9000, byItself: true }, { address: at(6), name: 'mine', leftMs: 9000 }];
    await lay([terminal(1), terminal(2)], { leaving });
    const told = (): readonly string[] => [...root().querySelectorAll('g-leaving-one')].map((one) => one.textContent.trim());
    expect(told()).toStrictEqual(['the test is closedUndo']);
    await press('Undo');
    program.answer(null, 5);
    await page.whenStable();
    expect([program.deeds, root().querySelector('g-board') !== null]).toStrictEqual([[{ kind: 'bring-back', terminal: at(5) }], true]);
    await key('KeyA', ALT);
    expect(told()).toStrictEqual(['mine is closedUndo Alt+Z', 'the test is closedUndo']);
  });
});

it('a closed card that is put at the last stage stays there like at any other', async () => {
  find('g-card[data-card="9"] .move').click();
  await page.whenStable();
  await choose('PR');
  await layBoard([closedCard(9, 'shop/pr')]);
  await answers();
  expect(note()).toBe('closed 9 is at \u201CPR\u201D Undo Alt+Z');
});

it('without a workflow that can be read the menu has only what is about the card', async () => {
  await layBoard([cardWith(1)], [{ ...SHOP, workflow: null, wrong: { why: 'It breaks off here.', line: 3 } }]);
  find('g-card[data-card="1"] .move').click();
  await page.whenStable();
  expect([find('g-menu p').textContent, menu()]).toStrictEqual(['task 1', ['Waits for…', 'Close the terminal Alt+X']]);
});
