import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardWith, closedCard, layBoard } from './testing/board';
import { inTheTerminal } from './testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root } from './testing/open-page';
import { PATIENTLY } from './testing/patience';
import { terminal } from './testing/pretend-connection';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });

describe('closing a terminal', () => {
  it.each<TerminalView['state']>([{ kind: 'idle' }, { kind: 'starting' }, { kind: 'stopped', code: 0, why: null }])('nothing is lost with one that is free or has ended, so it goes at once: %o', async (state) => {
    await lay([terminal(1, state)]);
    await key('KeyX', ALT);
    expect([program.deeds, root().querySelector('[role=alertdialog]')]).toStrictEqual([[{ kind: 'let-go', terminal: at(1) }], null]);
  });

  it('for a few seconds it can be brought back, with a press or a key, and then it is in front again', async () => {
    const leaving = [2, 3, 4, 5].map((number) => ({ address: at(number), name: `task ${number}`, leftMs: 9000 }));
    await lay([terminal(1)], { leaving });
    // Not more than three of them, the last one first.
    expect([...root().querySelectorAll('g-leaving-one')].map((one) => [...one.querySelectorAll('span, button')].map((part) => part.textContent.trim()).join(', '))).toStrictEqual(['task 5 is closed, Undo Alt+Z', 'task 4 is closed, Undo', 'task 3 is closed, Undo']);
    // The keyboard stays where the person writes.
    const held = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    find('g-leaving-one button', 'Undo').dispatchEvent(held);
    expect(held.defaultPrevented).toBe(true);
    find('g-leaving-one button', 'Undo').click();
    await key('KeyZ', ALT);
    find('g-leaving-one:last-child button', 'Undo').click();
    expect(program.deeds).toStrictEqual([5, 5, 3].map((number) => ({ kind: 'bring-back', terminal: at(number) })));
    await lay([terminal(1), terminal(3)]);
    program.answer(null, 3);
    await vi.waitFor(() => { expect(inFront()).toBe('task 3'); }, PATIENTLY);
  });

  it('of one that stands on the board it is said that its card stays there', async () => {
    await lay([terminal(1)], { leaving: [2, 3].map((number) => ({ address: at(number), name: `task ${number}`, leftMs: 9000 })) });
    await layBoard([closedCard(2, 'shop/plan'), cardWith(1)]);
    expect([...root().querySelectorAll('g-leaving-one span')].map((one) => one.textContent)).toStrictEqual(['task 3 is closed', 'task 2 is closed. Its card stays']);
  });

  it('one that an agent has closed is told of with the name of that. What was stopped in the middle of its work does not come back, and the key is for the one that does', async () => {
    const leaving = [{ address: at(2), name: 'the test', leftMs: 9000, by: 'SHOP-101' }, { address: at(3), name: 'the build', leftMs: 9000, by: 'SHOP-101', isOver: true }];
    await lay([terminal(1)], { leaving });
    const told = [...root().querySelectorAll('g-leaving-one')].map((one) => one.textContent.replaceAll(/\s+/gu, ' ').trim());
    expect(told).toStrictEqual(['the build is closed by SHOP-101', 'the test is closed by SHOP-101Undo Alt+Z']);
    await key('KeyZ', ALT);
    expect(program.deeds).toStrictEqual([{ kind: 'bring-back', terminal: at(2) }]);
    program.forget();
    await lay([terminal(1)], { leaving: leaving.slice(1) });
    await key('KeyZ', ALT);
    expect(program.deeds).toMatchObject([{ kind: 'type' }]);
  });

  it('the line below it runs once and does not begin anew with every letter', async () => {
    const lasts = (): string => find('g-leaving-one i').style.animationDuration;
    await lay([terminal(1)], { leaving: [{ address: at(2), name: 'shop', leftMs: 9000 }] });
    const first = lasts();
    await lay([terminal(1)], { leaving: [{ address: at(2), name: 'shop', leftMs: 4000 }] });
    expect([first, lasts()]).toStrictEqual(['9000ms', '9000ms']);
  });

  it('the second press of a double click closes nobody else: the neighbour is in front by then, with its button in the same place', async () => {
    await lay([terminal(1), terminal(2, { kind: 'stopped', code: 0, why: null })]);
    const press2 = async (place: string): Promise<void> => {
      find(`${place} button`, 'Close').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
      await page.whenStable();
    };
    await press2('g-terminal-head');
    await key('Digit2', ALT);
    await press2('g-stopped-bar');
    expect(program.deeds).toStrictEqual([]);
  });

  it('a question about one that has become free meanwhile says so, and then it can be brought back like any other', async () => {
    const leaving = [{ address: at(9), name: 'other', leftMs: 9000 }];
    await lay([terminal(1, { kind: 'working' })], { leaving });
    await press('Close');
    expect(find('g-leaving-ones').className).toBe('below');
    await lay([terminal(1, { kind: 'idle' })], { leaving });
    expect(find('[role=alertdialog]').textContent).toContain('It is not busy any more, so nothing is lost.');
    await press('Close it');
    expect([program.deeds, find('g-leaving-ones').className]).toStrictEqual([[{ kind: 'let-go', terminal: at(1) }], '']);
  });

  it('the key that brings one back is still ours when it is held after that: the agent hears nothing of it', async () => {
    await lay([terminal(1)], { leaving: [{ address: at(2), name: 'shop', leftMs: 9000 }] });
    await key('KeyZ', ALT);
    await lay([terminal(1), terminal(2)]);
    expect([(await key('KeyZ', { ...ALT, repeat: true })).defaultPrevented, program.deeds]).toStrictEqual([true, [{ kind: 'bring-back', terminal: at(2) }]]);
  });

  it('nobody is closed who is not seen: behind the form for a new one the key does nothing', async () => {
    await lay([terminal(1)]);
    await key('KeyN', ALT);
    await key('KeyX', ALT);
    expect([program.deeds, root().querySelector('g-new-terminal') === null]).toStrictEqual([[], false]);
    await key('Escape');
    await key('KeyX', ALT);
    expect(program.deeds).toStrictEqual([{ kind: 'let-go', terminal: at(1) }]);
  });

  it('while nobody can be brought back that key is for the agent', async () => {
    await lay([terminal(1)]);
    await key('KeyZ', ALT);
    expect(program.deeds).toStrictEqual([{ kind: 'type', terminal: at(1), text: '\u001Bz' }]);
  });

  it('the second press of a double click answers nothing, and a press beside the question keeps the terminal', async () => {
    await lay([terminal(1, { kind: 'working' })]);
    const click = async (part: string, words = ''): Promise<void> => {
      find(`g-close-question ${part}`, words).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      await page.whenStable();
    };
    await press('Close');
    await click('.beside');
    await click('button', 'Close it');
    expect([root().querySelector('g-close-question') === null, program.deeds]).toStrictEqual([false, []]);
    vi.setSystemTime(Date.now() + 500);
    await click('.beside');
    expect([root().querySelector('g-close-question'), program.deeds, inTheTerminal()]).toStrictEqual([null, [], true]);
  });

  it.each<[TerminalView['state'], string]>([
    [{ kind: 'working' }, 'It is in the middle of something: working.'],
    [{ kind: 'background' }, 'It is in the middle of something: command still running.'],
    [{ kind: 'waiting', about: null }, 'It is in the middle of something: waits for you.'],
  ])('one that is busy is asked about first: %o', async (state, words) => {
    await lay([terminal(1, state, { name: 'shop' })]);
    await press('Close');
    expect(find('[role=alertdialog]').textContent).toContain('Close “shop”?');
    expect(find('[role=alertdialog]').textContent).toContain(words);
    expect(program.deeds).toStrictEqual([]);
    await key('Escape');
    expect([root().querySelector('[role=alertdialog]'), inTheTerminal()]).toStrictEqual([null, true]);
    await key('KeyX', ALT);
    await press('Keep it');
    expect([root().querySelector('[role=alertdialog]'), program.deeds]).toStrictEqual([null, []]);
    await key('KeyX', ALT);
    expect(document.activeElement?.textContent).toContain('Close it');
    await press('Close it');
    expect(program.deeds).toStrictEqual([{ kind: 'close', terminal: at(1) }]);
  });
});
