import { MOST_REMARKS } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recent } from '../../testing/files';
import { appears, click, tell, text, toRead } from '../../testing/files-page';
import { inTheTerminal } from '../../testing/look';
import { ALT, find, key, lay, openPage, page, press, program, root } from '../../testing/open-page';
import { terminal } from '../../testing/pretend-connection';
import { resizeWindow } from '../../testing/browser-parts';
import { FILE, PLAN, about, mark, noted, openPlan, say, settled } from '../../testing/remarks';
import { markedIn } from './in-a-document';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await toRead(recent('plan.md'), recent('a.ts'));
});
afterEach(() => {
  page.destroy();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const isThere = (selector: string): boolean => root().querySelector(selector) !== null;
/** What the program was told the last that is noted in the plan. */
const kept = (): unknown => program.questions('remark').at(-1);
/** The words below which the browser draws a line, and the numbers beside them. */
const drawn = (name = 'g-remark'): readonly unknown[] => [[...CSS.highlights.get(name) ?? []].map(String), [...root().querySelectorAll('g-document .remark-no')].map((one) => one.textContent)];

describe('something to say about a place in a document', () => {
  it('is written in a box beside what is marked, and stays there with a number. What is marked is seen while the person writes, and then they go on in the document', async () => {
    await openPlan();
    await mark('comes from');
    expect(text('g-noting')).toBe('Note Alt+C');
    await click('g-noting button');
    expect([drawn('g-remark-begun')[0], document.activeElement?.tagName, isThere('g-noting > button')]).toStrictEqual([['comes from'], 'TEXTAREA', false]);
    await say(' Take it from the server. ');
    await key('Enter');
    expect(kept()).toStrictEqual({ kind: 'remark', path: FILE, remarks: [{ id: expect.any(Number) as number, from: 3, to: 4, lines: [PLAN[2], PLAN[3]], quote: 'comes from', skips: 0, words: 'Take it from the server.' }] });
    expect([drawn(), drawn('g-remark-begun')[0], document.activeElement]).toStrictEqual([[['comes from'], ['1']], [], find('g-document')]);
    expect([text('g-file-view .noted'), find('g-document .remark-no').title]).toStrictEqual(['1 note, not sent yet', 'Take it from the server.']);
  });

  it('may be about words that stand there twice, or about several pieces. It is found again in the same place', async () => {
    await openPlan();
    for (const [first, last] of [['price again', 'price again'], ['later', 'later']] as const) {
      await mark(first, last);
      await key('KeyC', ALT);
      await say('Why?');
      await key('Enter');
    }
    expect(kept()).toMatchObject({ remarks: [{ from: 3, to: 4, quote: 'price again', skips: 0 }, { from: 6, to: 7, skips: 0 }] });
    await mark('price', 'price');
    await key('KeyC', ALT);
    await say('Which one?');
    await key('Enter');
    expect([drawn()[1], text('g-file-view .noted')]).toStrictEqual([['1', '2', '3'], '3 notes, not sent yet']);
    // All three were written in one moment, and no two are taken for the same one.
    const last = program.questions('remark').at(-1)?.remarks ?? [];
    expect(new Set(last.map(({ id }) => id)).size).toBe(3);
  });

  it('is not written down when the person says so, or has written nothing. A new line in it is none of its end, and neither is the key that ends a word of another alphabet', async () => {
    await openPlan();
    await mark('comes from');
    await key('KeyC', ALT);
    await say('one');
    const isForTheField = [!(await key('Enter', { shiftKey: true })).defaultPrevented, !(await key('Enter', { isComposing: true })).defaultPrevented];
    await key('Escape');
    expect([isForTheField, isThere('g-remark-box'), isThere('g-file-view'), kept()]).toStrictEqual([[true, true], false, true, undefined]);
    await mark('comes from');
    await key('KeyC', ALT);
    await key('Enter');
    expect([isThere('g-remark-box'), kept()]).toStrictEqual([false, undefined]);
  });

  it('can be done with the mouse alone: a press on a button takes nothing from what is marked. When it cannot be kept the person hears why', async () => {
    await openPlan();
    for (const ends of ['Cancel', 'Note it']) {
      await mark('comes from');
      expect(find('g-noting button').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false);
      await click('g-noting button');
      await say(ends);
      await click('g-remark-box button', ends);
    }
    expect([isThere('g-remark-box'), program.questions('remark').map(({ remarks }) => remarks.map(({ words }) => words))]).toStrictEqual([false, [['Note it']]]);
    await tell('remark', 'The disk is full.');
    expect(text('.notice')).toBe('The disk is full.');
  });

  it('is written down when the person goes on somewhere else, and not when they only press beside its field', async () => {
    await openPlan();
    await mark('comes from');
    await key('KeyC', ALT);
    await say('one');
    find('g-remark-box').focus();
    await settled();
    expect([isThere('g-remark-box'), kept()]).toStrictEqual([true, undefined]);
    await key('Digit2', ALT);
    await settled();
    expect([isThere('g-remark-box'), kept()]).toMatchObject([false, { path: FILE, remarks: [{ words: 'one' }] }]);
  });

  it('needs a marked place, and the key is for the window only while the keyboard is in the file', async () => {
    await openPlan();
    find('g-document').focus();
    await key('KeyC', ALT);
    expect([text('.notice'), isThere('g-remark-box')]).toStrictEqual(['Mark the place in the file first. Then you can note something about it.', false]);
    await key('Escape');
    expect([inTheTerminal(), (await key('KeyC', ALT)).defaultPrevented && isThere('g-remark-box')]).toStrictEqual([true, false]);
  });

  it('has its button behind the last word of the row that is marked, and not over what stands there', async () => {
    await openPlan();
    // The marked words themselves, and behind them the rest of their row and the next one.
    vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(function rowsOf(this: Range) { return (String(this) === 'comes from' ? [new DOMRect(10, 20, 60, 18)] : [new DOMRect(70, 20, 90, 18), new DOMRect(0, 40, 300, 18)]) as unknown as DOMRectList; });
    await mark('comes from');
    const { beside, free } = markedIn(find('g-document'), PLAN.join('\n')) ?? { beside: new DOMRect(), free: 0 };
    expect([beside.left, beside.top, free]).toStrictEqual([10, 20, 160]);
  });

  it('has an end: nobody finds their way among more than fifty', async () => {
    await openPlan();
    await noted(...Array.from({ length: MOST_REMARKS }, (_one, place) => about(place + 1, 3, 'price', 'Why?')));
    await mark('comes from');
    await key('KeyC', ALT);
    expect([text('.notice'), isThere('g-remark-box')]).toStrictEqual(['You have noted 50 places in this file. Send them first.', false]);
  });

  it('has no button while the mouse is still held, when nothing is marked any more, or when it was scrolled away', async () => {
    await openPlan();
    await mark('comes from');
    const button = (): boolean => isThere('g-noting > button');
    find('g-noting kbd').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await settled();
    expect(button()).toBe(true);
    find('g-document').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await settled();
    expect(button()).toBe(false);
    window.dispatchEvent(new Event('pointerup'));
    document.dispatchEvent(new Event('pointerup'));
    await settled();
    expect(button()).toBe(true);
    vi.spyOn(Range.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -50, 10, 10));
    find('g-document').dispatchEvent(new Event('scroll'));
    await settled();
    expect(button()).toBe(false);
  });
});

describe('a note that is there', () => {
  const NOTES = [about(1, 7, 'much later', 'When?'), about(2, 3, 'The price', 'Which one?')];

  it('is numbered from the top, and is seen, changed and taken away by its number or by a press on its words', async () => {
    await openPlan();
    await noted(...NOTES);
    expect(drawn()).toStrictEqual([['The price', 'much later'], ['1', '2']]);
    await click('g-document .remark-no', '2');
    expect(text('g-remark-box')).toBe('When? Change Remove');
    await click('g-remark-box button', 'Change');
    await say('Name the step.');
    await key('Enter');
    expect(kept()).toMatchObject({ remarks: [{ id: 1, words: 'Name the step.' }, { id: 2, words: 'Which one?' }] });
    vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 100, 20)] as unknown as DOMRectList);
    await noted(...NOTES);
    const pressAt = async (x: number): Promise<void> => { find('g-document p').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: 10 })); await page.whenStable(); };
    await pressAt(500);
    expect(isThere('g-remark-box')).toBe(false);
    await pressAt(50);
    await click('g-remark-box button', 'Remove');
    expect(kept()).toMatchObject({ remarks: [{ id: 1 }] });
  });

  it('stands beside its place when the window becomes narrower, also where a document has nothing to mark', async () => {
    await openPlan(['# Coupons', '', '---', '']);
    await noted({ ...about(1, 3, '---', 'Why a line?'), lines: ['---'] });
    const before = find('g-document .remark-no');
    resizeWindow();
    expect([drawn(), find('g-document .remark-no') === before]).toStrictEqual([[[], ['1']], false]);
    await noted();
    resizeWindow();
    expect(drawn()).toStrictEqual([[], []]);
  });

  it('shows its words when the mouse is over the marked ones', async () => {
    await openPlan();
    vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 100, 20)] as unknown as DOMRectList);
    await noted(about(1, 3, 'The price', 'Which one?'));
    const over = (x: number): string => { find('g-document p').dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: 10 })); return find('g-document').title; };
    expect([over(50), over(500)]).toStrictEqual(['Which one?', '']);
  });

  it('stays where its words go, and says so when somebody has changed that place', async () => {
    await openPlan(['New.', '', ...PLAN.slice(0, 3), 'The server writes it down.', ...PLAN.slice(4)]);
    await noted(...NOTES);
    expect(drawn()).toStrictEqual([['The price', 'much later'], ['1', '2']]);
    await noted(about(1, 4, 'asks the price', 'Why?'));
    expect([drawn(), find('g-document .remark-no').className, find('g-document .remark-no').title]).toStrictEqual([[[], ['1']], 'remark-no changed', 'Why?\n\nThis place has changed since']);
    await click('g-document .remark-no');
    expect(text('g-remark-box')).toBe('Why? This place has changed since. The agent is told so, and gets what stood there. Change Remove');
  });

  it('cannot be changed while it waits in a message, and a press on a part of the document that does something does only that', async () => {
    await openPlan(['- [ ] The price', '']);
    await lay([terminal(1, { kind: 'working' }, { toSend: { words: 'Notes', of: 'remarks', waitsFor: 'its-turn', remarks: { path: FILE, ids: [1], words: '' } } }), terminal(2)]);
    vi.spyOn(Range.prototype, 'getClientRects').mockReturnValue([new DOMRect(0, 0, 100, 20)] as unknown as DOMRectList);
    await noted({ ...about(1, 1, 'The price', 'Which one?'), lines: ['- [ ] The price'] });
    find('g-document input').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 10 }));
    await page.whenStable();
    expect(isThere('g-remark-box')).toBe(false);
    await click('g-document .remark-no');
    expect([text('g-remark-box'), document.activeElement, text('g-file-view .noted')]).toStrictEqual(['Which one? It waits in a message to the agent. Take that back to change it.', find('g-remark-box'), '1 note, on the way to the agent']);
    await key('Escape');
    expect(isThere('g-remark-box')).toBe(false);
  });
});

it('notes in a file that is gone are read below its name, and can be taken away there', async () => {
  const two = [about(1, 3, 'The price', 'Which one?'), about(2, 7, 'later', 'When?')];
  await press('plan.md');
  await tell('file', { isThere: false, file: null, picture: null });
  expect(isThere('g-file-view footer')).toBe(false);
  await noted(...two);
  expect(text('g-file-view footer')).toBe('2 notes, not sent yet Which one? The price When? later Remove them');
  // One of them is in a message that waits. It stays until its agent has it.
  await lay([terminal(1, { kind: 'working' }, { toSend: { words: 'Notes', of: 'remarks', waitsFor: 'its-turn', remarks: { path: FILE, ids: [1], words: '' } } }), terminal(2)]);
  await press('Remove them');
  expect(kept()).toStrictEqual({ kind: 'remark', path: FILE, remarks: [two[0]] });
  expect(text('g-file-view footer')).toBe('1 note, on the way to the agent Which one? The price');
});

it('the window says above that something is noted and not sent in a file that is not in front, leads there, and does not close over it', async () => {
  const closes = (): boolean => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  await openPlan();
  expect(closes()).toBe(true);
  await noted(about(1, 3, 'The price', 'Which one?'));
  expect([closes(), isThere('header .unsent')]).toStrictEqual([false, false]);
  await press('a.ts');
  expect([text('header .unsent'), find('header .unsent').title]).toStrictEqual(['1 message not sent', 'plan.md']);
  await click('header .unsent');
  await appears('g-document .remark-no', '1');
  expect([text('g-file-view h3'), isThere('header .unsent')]).toStrictEqual(['plan.md', false]);
});

it('whoever has pressed a line of the list goes on in the file when that takes the whole width. The text would move away under their mouse', async () => {
  await openPlan();
  find('g-recent-files button', 'plan.md').focus();
  await key('KeyK', ALT);
  await settled();
  expect(document.activeElement).toBe(find('g-document'));
});
