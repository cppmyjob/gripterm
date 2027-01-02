import { USUAL_SETTINGS } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOP, cardWith, cells, closedCard, layBoard } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { deskWith, marked, terminal } from '../testing/pretend-connection';

const WAITS = { kind: 'waiting', about: null } as const;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const isOpen = (): boolean => root().querySelector('g-board') !== null;
/** What the program is asked to remember about the board. */
const arranged = (): readonly unknown[] => program.sent.flatMap((letter) => (letter.kind === 'arrange-board' ? [letter.board] : []));
const viewed = (): unknown => program.sent.findLast((letter) => letter.kind === 'view');
const card = (number: number): HTMLElement => find(`g-board [data-card="${number}"]`);
const click = async (one: HTMLElement, detail = 1): Promise<void> => { one.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); one.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail })); await page.whenStable(); };
const passes = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); await page.whenStable(); };

describe('the board', () => {
  it('lies over the list, the terminal and the files, which stay as they are, and nobody has the terminal before them meanwhile', async () => {
    await lay([terminal(1), terminal(2)]);
    program.forget();
    await key('KeyA', ALT);
    expect([isOpen(), arranged(), inTheTerminal(), viewed()]).toStrictEqual([true, [{ open: true, folded: [], order: [] }], false, { kind: 'view', terminal: null }]);
    expect([...root().querySelectorAll('g-terminal-list, main')].map((one) => one.hasAttribute('inert'))).toStrictEqual([true, true]);
    // Its terminal gets no other size and is shown as before.
    expect(program.sent.filter(({ kind }) => ['room', 'unwatch', 'watch'].includes(kind))).toStrictEqual([]);
    await key('KeyA', ALT);
    expect([isOpen(), inTheTerminal(), viewed()]).toStrictEqual([false, true, { kind: 'view', terminal: { machine: 'home', number: 1 } }]);
  });

  it('is there at once when it was open the last time, and what the window knows since counts for more', async () => {
    const said = (open: boolean): void => { program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, board: { open, folded: ['blog'], order: ['blog'] } } }); };
    said(true);
    await lay([terminal(1)]);
    await layBoard([]);
    expect([isOpen(), [...root().querySelectorAll('g-lane h3')].map((one) => one.textContent)]).toStrictEqual([true, ['Blog', 'Shop']]);
    await press('Board');
    said(true);
    await page.whenStable();
    expect([isOpen(), arranged().at(-1)]).toStrictEqual([false, { open: false, folded: ['blog'], order: ['blog'] }]);
  });

  it('shows every terminal once: at its stage, or below in no workflow. Those below another one are lines in its card, and a closed one is paler', async () => {
    await lay([terminal(1, WAITS), terminal(2, undefined, { group: 2 }), terminal(3, undefined, { group: 2, name: 'tester' }), terminal(4)]);
    await layBoard([cardWith(2, 'shop/code'), closedCard(9, 'shop/code', { note: 'ask Ann', forMs: 180_000 }), cardWith(1, 'blog/draft')]);
    await key('KeyA', ALT);
    expect(cells(root())).toStrictEqual(['shop/code: 2 9*', 'blog/draft: 1', '-: 4']);
    expect([wordsIn(card(1)), wordsIn(card(2)), wordsIn(card(9)), wordsIn(card(4))]).toStrictEqual(['1 task 1 First Agent waits for you now Move', '2 task 2 First Agent free now Move First Agent tester free now', 'closed 9 First Agent closed 3 min ask Ann Go on Done Move', '3 task 4 First Agent free now Put on a stage']);
    expect([wordsIn(find('g-board .tools')), wordsIn(find('g-lane header', 'Shop')), wordsIn(find('.loose header'))]).toStrictEqual(['Board 4 terminals, 2 workflows New workflow', 'Shop 1 terminal, 1 closed Edit ⋯', 'In no workflow Drag one to a stage']);
    expect([...root().querySelectorAll('g-board .calls:not(g-state-of)')].map((one) => (one as HTMLElement).dataset.card)).toStrictEqual(['1']);
    // The one below it asks now, and its card calls.
    await lay([terminal(1), terminal(2, undefined, { group: 2 }), terminal(3, WAITS, { group: 2, name: 'tester' }), terminal(4)]);
    expect([...root().querySelectorAll('g-board .calls:not(g-state-of)')].map((one) => (one as HTMLElement).dataset.card)).toStrictEqual(['2']);
  });

  it('says what an agent asks, what the person has noted, and that a stage is gone from the file', async () => {
    await lay([marked(1, 'asks', { note: 'demo on Friday' })]);
    program.say({ kind: 'words', words: [{ terminal: { machine: 'home', number: 1 }, words: 'One price for all?' }] });
    await layBoard([cardWith(1, '', { isGone: true })]);
    await key('KeyA', ALT);
    expect(wordsIn(card(1))).toBe('1 task 1 First Agent asks you now its stage is gone demo on Friday Put on a stage One price for all?');
    expect(card(1).querySelector('.title')?.getAttribute('aria-label')).toBe('task 1, free, in no workflow');
  });

  it('without a workflow and without a terminal says so', async () => {
    await lay([]);
    await press('Board');
    await layBoard([], []);
    expect([wordsIn(find('g-board .tools')), root().querySelector('g-new-workflow') !== null, wordsIn(find('g-board .loose')), root().querySelector('g-board form')]).toStrictEqual(['Board 0 terminals, 0 workflows', true, 'In no workflow There are no terminals.', null]);
    await lay([terminal(1)]);
    await layBoard([cardWith(1)], []);
    expect(find('g-board .move').textContent).toBe('Move');
    await layBoard([cardWith(1, 'shop/plan')], [SHOP]);
    expect(find('g-board .nobody').textContent).toBe('Every terminal stands at a stage. Drag one here to take it out.');
  });
});

describe('from the board into a terminal and back', () => {
  beforeEach(async () => {
    await lay([terminal(1), terminal(2, undefined, { group: 2 }), terminal(3, undefined, { group: 2 }), terminal(4)]);
    await layBoard([cardWith(1, 'shop/plan'), cardWith(2, 'shop/code'), closedCard(9, 'shop/pr')]);
    await key('KeyA', ALT);
  });

  it('a press on a card leads there, and what is typed goes to its agent. Back on the board that card is outlined', async () => {
    await click(card(2));
    expect([isOpen(), inFront(), inTheTerminal()]).toStrictEqual([false, 'task 2', true]);
    await key('KeyA', ALT);
    expect([isOpen(), find('g-card.on').dataset.card, document.activeElement?.closest('g-card')?.getAttribute('data-card')]).toStrictEqual([true, '2', '2']);
  });

  it('a press on a line leads to that one, and its card is the one of the first in its group', async () => {
    await click(find('g-board .under button', 'task 3'));
    expect([isOpen(), inFront()]).toStrictEqual([false, 'task 3']);
    await key('KeyA', ALT);
    expect(find('g-card.on').dataset.card).toBe('2');
  });

  it('Enter on a card does the same, and Alt with A leads into the outlined one', async () => {
    find('g-card[data-card="4"] .title').focus();
    find('g-card[data-card="4"] .title').click();
    await page.whenStable();
    expect([isOpen(), inFront()]).toStrictEqual([false, 'task 4']);
    await press('Board');
    find('g-card[data-card="1"] .title').focus();
    await key('KeyA', ALT);
    expect([isOpen(), inFront()]).toStrictEqual([false, 'task 1']);
  });

  it('Alt with A twice leads back into the terminal they were in, also when that one stands below another', async () => {
    await key('KeyA', ALT);
    await click(find('g-terminal-list button', 'task 3'));
    await key('KeyA', ALT);
    expect(find('g-card.on').dataset.card).toBe('2');
    await key('KeyA', ALT);
    expect([isOpen(), inFront(), inTheTerminal()]).toStrictEqual([false, 'task 3', true]);
  });

  it('in a folded lane no card is outlined, and no key is for one that nobody sees', async () => {
    await key('KeyA', ALT);
    await click(find('g-terminal-list button', 'task 1'));
    await key('KeyA', ALT);
    find('g-lane .fold').click();
    await page.whenStable();
    program.forget();
    await key('KeyX', ALT);
    await key('KeyA', ALT);
    await key('KeyA', ALT);
    await key('KeyX', ALT);
    expect([program.deeds, root().querySelector('g-card.on'), document.activeElement?.tagName, isOpen()]).toStrictEqual([[], null, 'G-BOARD', true]);
  });

  it('a list about a file does not stay over the board', async () => {
    await key('KeyA', ALT);
    const { menu } = page.componentInstance as unknown as { readonly menu: { readonly asked: { set: (asked: unknown) => void } } };
    menu.asked.set({ path: 'C:\\work\\a.ts', isFolder: false, stands: 'list', x: 1, y: 1 });
    await page.whenStable();
    expect(root().querySelector('g-file-menu')).not.toBeNull();
    await key('KeyA', ALT);
    expect(root().querySelector('g-file-menu')).toBeNull();
  });

  it('the second press of a double click does nothing where the board was, and neither does the one that opens it', async () => {
    await click(card(4));
    const list = find('g-terminal-list button', 'task 1');
    await click(list, 2);
    expect(inFront()).toBe('task 4');
    await click(find('button', 'Board'), 1);
    await click(find('button', 'Board'), 2);
    expect(isOpen()).toBe(true);
    // Two presses that have both begun there are heard, however soon that is.
    await passes(1);
    const heard: number[] = [];
    find('.tools').addEventListener('click', ({ detail }) => { heard.push(detail); });
    for (const detail of [1, 2]) await click(find('.tools'), detail);
    expect(heard).toStrictEqual([1, 2]);
  });

  it('a press that has begun in one of its buttons, or that is the second one, leads nowhere, and neither does one on a closed card', async () => {
    const move = find('g-card[data-card="1"] .move');
    move.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    card(1).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await click(card(1), 2);
    await click(card(9));
    expect(isOpen()).toBe(true);
  });

  it('the board is scrolled as it was left', async () => {
    const rolls = find('g-board .rolls');
    rolls.scrollTop = 230;
    rolls.dispatchEvent(new Event('scroll'));
    await click(card(1));
    await key('KeyA', ALT);
    expect(find('g-board .rolls').scrollTop).toBe(230);
  });

  it('with the keyboard on no card it is on the board, so the arrows are heard', async () => {
    await key('KeyA', ALT);
    await lay([]);
    await key('KeyA', ALT);
    expect(document.activeElement?.tagName).toBe('G-BOARD');
  });
});

describe('the keys of the window on the board', () => {
  const FOUR: readonly TerminalView[] = [terminal(1), terminal(2, WAITS), terminal(3), terminal(4)];
  beforeEach(async () => {
    await lay(FOUR);
    await layBoard([cardWith(1, 'shop/plan')]);
    await key('KeyA', ALT);
    program.forget();
  });

  it('a number leads to its terminal, and one that nobody has leads nowhere', async () => {
    await key('Digit9', ALT);
    expect(isOpen()).toBe(true);
    await key('Digit3', ALT);
    expect([isOpen(), inFront()]).toStrictEqual([false, 'task 3']);
  });

  it('who waits: into the terminal, and the round ends on the board', async () => {
    await key('KeyJ', ALT);
    expect([isOpen(), inFront()]).toStrictEqual([false, 'task 2']);
    await key('KeyJ', ALT);
    expect([isOpen(), find('g-card.on').dataset.card]).toStrictEqual([true, '1']);
  });

  it('the form for a new terminal is seen, and afterwards the board is there again', async () => {
    await key('KeyN', ALT);
    expect([isOpen(), root().querySelector('g-new-terminal') !== null]).toStrictEqual([false, true]);
    await key('Escape');
    expect([isOpen(), root().querySelector('g-new-terminal')]).toStrictEqual([true, null]);
  });

  it('without any terminal the form for a new one has the keyboard when the board has gone', async () => {
    const isInTheForm = (): boolean => (document.activeElement?.closest('g-new-terminal') ?? null) !== null;
    await lay([]);
    // It is there already, below the board, and does not take the keyboard away from that.
    expect([isOpen(), isInTheForm()]).toStrictEqual([true, false]);
    await key('KeyN', ALT);
    expect([isOpen(), isInTheForm()]).toStrictEqual([false, true]);
  });

  it('the settings lie over it, and Escape is for them', async () => {
    await key('Comma', { ctrlKey: true });
    expect(root().querySelector('g-settings')).not.toBeNull();
    await key('Escape');
    expect([isOpen(), root().querySelector('g-settings')]).toStrictEqual([true, null]);
  });

  it('those that are about the terminal below it or about files do nothing, and no agent hears them', async () => {
    for (const code of ['KeyE', 'KeyS', 'KeyF', 'KeyK', 'KeyI', 'PageUp', 'PageDown', 'F6']) expect((await key(code, code === 'F6' ? {} : ALT)).defaultPrevented).toBe(true);
    await key('KeyX', { ...ALT, shiftKey: true });
    expect([isOpen(), program.deeds, program.sent.some(({ kind }) => kind === 'arrange')]).toStrictEqual([true, [], false]);
  });

  it('there is no button for the files there, and the line below says what the keys do here', async () => {
    expect([...root().querySelectorAll('header button.settings')].map((one) => wordsIn(one))).toStrictEqual(['Board Alt+A', 'Settings Ctrl+,']);
    expect([...root().querySelectorAll('footer span')].map((one) => one.textContent.trim())).toStrictEqual(['← ↑ ↓ → choose', 'Enter its terminal', 'Shift+← ↑ ↓ → move it', 'M move to…', 'Alt+1…0 go to', 'Alt+J who waits', 'Alt+Z undo', 'Alt+X close']);
    await key('KeyA', ALT);
    expect([...root().querySelectorAll('header button.settings')].map((one) => wordsIn(one))).toStrictEqual(['Board Alt+A', 'Files Alt+F', 'Settings Ctrl+,']);
  });

  it('a message that was not sent leads away from the board, to where it is', async () => {
    program.say(deskWith([terminal(1), terminal(2, undefined, { begun: true })]));
    await page.whenStable();
    await press('1 message not sent');
    expect([isOpen(), inFront()]).toStrictEqual([false, 'task 2']);
  });
});

describe('while the mouse is on its way', () => {
  const moves = async (): Promise<void> => { find('g-board').dispatchEvent(new PointerEvent('pointermove', { bubbles: true })); await page.whenStable(); };
  beforeEach(async () => {
    await lay([terminal(1), terminal(2)]);
    await layBoard([cardWith(1, 'shop/plan'), cardWith(2, 'shop/plan')]);
    await key('KeyA', ALT);
    await moves();
    await lay([terminal(1), terminal(2), terminal(3)]);
    await layBoard([cardWith(1, 'shop/code'), cardWith(2, 'shop/plan'), cardWith(3, 'shop/plan')]);
  });

  it('nobody else moves a card, and a new one does not come between: that waits until the mouse rests or goes away', async () => {
    expect(cells(root())).toStrictEqual(['shop/plan: 1 2']);
    await passes(3000);
    expect(cells(root())).toStrictEqual(['shop/plan: 2 3', 'shop/code: 1']);
    await moves();
    await layBoard([cardWith(2, 'shop/plan'), cardWith(1, 'shop/pr'), cardWith(3, 'shop/plan')]);
    find('g-board').dispatchEvent(new PointerEvent('pointerleave'));
    await page.whenStable();
    expect(cells(root())).toStrictEqual(['shop/plan: 2 3', 'shop/pr: 1']);
  });

  it('what the person takes back is so at once, however the mouse moves', async () => {
    await key('KeyZ', ALT);
    await moves();
    await layBoard([cardWith(1, 'shop/pr'), cardWith(2, 'shop/plan'), cardWith(3, 'shop/code')]);
    program.answer(null);
    await new Promise((resolve) => { setTimeout(resolve); });
    await moves();
    expect(cells(root())).toStrictEqual(['shop/plan: 2', 'shop/code: 3', 'shop/pr: 1']);
  });

  it('but one that has gone is gone', async () => {
    await lay([terminal(2), terminal(3)]);
    await layBoard([cardWith(2, 'shop/plan'), cardWith(3, 'shop/plan')]);
    expect(cells(root())).toStrictEqual(['shop/plan: 2']);
  });
});
