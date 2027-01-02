import type { AwaitedView, CardView, LeavingView, TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardWith, layBoard, laneWith, stageWith } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { resizeWindow } from '../testing/browser-parts';
import { inTheTerminal } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const TEAM = laneWith('Team', [stageWith('Plan', { say: '/plan' }), stageWith('Code', { optional: true }), stageWith('Review', { say: '/review-code' }), 'PR'], { people: ['PM', 'QA'] });
const BLOG = laneWith('Blog', ['Draft', 'Publish']);
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const waits = (...who: readonly string[]): readonly AwaitedView[] => who.map((one, place) => ({ who: one, forMs: 180_000 - place * 60_000 }));
/** The second one stands below the first. */
const GROUP = [terminal(1, { kind: 'idle' }, { group: 1 }), terminal(2, { kind: 'idle' }, { group: 1, openedBy: 'task 1', opener: 1 }), terminal(3), terminal(4)];
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});
const open = async (...cards: readonly CardView[]): Promise<void> => {
  await lay(GROUP);
  await layBoard(cards, [TEAM, BLOG]);
  program.forget();
};
const strip = (): string | null => { const one = root().querySelector('g-stages nav'); return one === null ? null : wordsIn(one); };
const isAt = (): string | undefined => root().querySelector('g-stages [aria-current=step]')?.textContent;
const button = (words: string): HTMLButtonElement => find('g-stages nav button', words) as HTMLButtonElement;
const pressOn = async (words: string): Promise<void> => { button(words).click(); await page.whenStable(); };
const answers = async (refused: string | null = null): Promise<void> => { program.answer(refused); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
/** What the person has done. That nobody looks at a terminal any more its program hears too. */
const deeds = (): readonly unknown[] => program.sent.flatMap((letter) => (letter.kind === 'command' && letter.deed.kind !== 'type' ? [letter.deed] : []));
const note = (): string | null => { const one = root().querySelector('g-note .note'); return one === null ? null : wordsIn(one); };
const field = (): HTMLInputElement | null => root().querySelector('g-stages section input');
const hasTheField = (): boolean => field() !== null && document.activeElement === field();
const writes = async (words: string): Promise<void> => { (field() as HTMLInputElement).value = words; find('g-stages section form').dispatchEvent(new SubmitEvent('submit', { cancelable: true })); await page.whenStable(); };
const escapes = async (): Promise<void> => { document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await page.whenStable(); };

describe('the line above a terminal', () => {
  it('is there above every one as soon as there is a workflow, and says where it stands', async () => {
    await lay(GROUP);
    await layBoard([], []);
    expect(strip()).toBeNull();
    await open(cardWith(1, 'team/code', { awaits: waits('qa', 'release 2') }), cardWith(3), cardWith(4, '', { isGone: true }));
    expect([strip(), isAt()]).toStrictEqual(['Team Plan Code Review PR Waits for PM QA 3 min release 2 2 min \u2026', 'Code']);
    expect([...root().querySelectorAll('g-stages .person')].map((one) => one.ariaPressed)).toStrictEqual(['false', 'true', 'true']);
    expect([...root().querySelectorAll('g-stages .optional, g-stages .far')].map((one) => one.textContent)).toStrictEqual(['Code', 'PR']);
    await key('Digit2', ALT);
    expect([inFront(), strip()]).toStrictEqual(['task 3', 'In no workflow Put on a stage Waits for somebody\u2026']);
    await key('Digit3', ALT);
    expect(strip()).toBe('Its stage is gone Put on a stage Waits for somebody\u2026');
  });

  it('a press on a stage moves its card there. The person goes on with the agent, and can take it back', async () => {
    await open(cardWith(1, 'team/plan'));
    // The keyboard stays with the agent all the time.
    const held = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    button('Review').dispatchEvent(held);
    expect(held.defaultPrevented).toBe(true);
    await pressOn('Review');
    expect([deeds(), isAt(), inTheTerminal()]).toStrictEqual([[{ kind: 'place', terminal: at(1), at: { workflow: 'team', stage: 'review' } }], 'Review', true]);
    await answers();
    await layBoard([cardWith(1, 'team/review')], [TEAM, BLOG]);
    expect(note()).toBe('task 1 is at \u201CReview\u201D Undo Alt+Z');
    await press('Undo Alt+Z');
    expect(deeds().at(-1)).toStrictEqual({ kind: 'undo' });
  });

  it('a press on the stage where it stands opens all that can be done with the card. A button to close it stands above already', async () => {
    await open(cardWith(1, 'team/plan'), cardWith(3));
    await pressOn('Plan');
    expect([...root().querySelectorAll('g-menu button')].map((one) => wordsIn(one))).toStrictEqual(['Plan 1 it is here', 'Code 2', 'Review 3', 'PR 4', 'Blog another workflow', 'Waits for PM', 'Waits for QA', 'Waits for something else\u2026', 'In no workflow']);
    await escapes();
    expect([root().querySelector('g-menu'), inTheTerminal()]).toStrictEqual([null, true]);
    await key('Digit2', ALT);
    await pressOn('Put on a stage');
    find('g-menu button', 'Code').click();
    await page.whenStable();
    expect([deeds(), inTheTerminal()]).toStrictEqual([[{ kind: 'place', terminal: at(3), at: { workflow: 'team', stage: 'code' } }], true]);
  });

  it('whoever stands below another one is at the stage of that one, and what it waits for is noted for both', async () => {
    await open(cardWith(1, 'team/code', { offers: true }));
    await key('Digit1', ALT);
    await key('Digit1', ALT);
    expect([inFront(), isAt(), strip()]).toStrictEqual(['task 2', 'Code', 'Team Plan Code Review PR Waits for PM QA \u2026']);
    expect([...new Set(['Plan', 'Code', 'PR'].map((stage) => `${button(stage).disabled} ${button(stage).title}`))]).toStrictEqual(['false Press it if it works at this one', 'false \u201Ctask 2\u201D works at this stage']);
    await pressOn('QA');
    await answers();
    expect([deeds(), note(), inFront(), inTheTerminal()]).toStrictEqual([[{ kind: 'wait-for', terminal: at(1), who: 'QA', isOver: false }], 'task 1 waits for QA Undo Alt+Z', 'task 2', true]);
  });
});

describe('whom a terminal waits for', () => {
  it('is one press for those who take part, and another one when it has come', async () => {
    await open(cardWith(1, 'team/code', { awaits: waits('PM') }));
    await pressOn('QA');
    await pressOn('PM');
    expect(deeds()).toStrictEqual([['QA', false], ['PM', true]].map(([who, isOver]) => ({ kind: 'wait-for', terminal: at(1), who, isOver })));
  });

  it('has room for as many of them as there is, and a button says how many more there are. It opens all that can be done with the card', async () => {
    await open(cardWith(1, 'team/code', { awaits: waits('release 2') }));
    const people = (): readonly HTMLElement[] => [...root().querySelectorAll<HTMLElement>('g-stages .person')];
    const last = (): HTMLButtonElement => find('g-stages .more') as HTMLButtonElement;
    const seen = (): readonly unknown[] => [people().filter((one) => !one.classList.contains('unseen')).map((one) => one.dataset.who), last().textContent];
    expect(seen()).toStrictEqual([['PM', 'QA', 'release 2'], '\u2026']);
    // The line is full, and the one that is waited for comes before the others.
    const lies = (...tops: readonly number[]): void => { for (const [place, one] of people().entries()) Object.defineProperty(one, 'offsetTop', { configurable: true, value: tops[place] }); };
    lies(32, 32, 6);
    resizeWindow();
    await page.whenStable();
    expect([seen(), last().title, people().at(-1)?.parentElement?.classList.contains('full')]).toStrictEqual([[['release 2'], '+2'], 'PM and QA, or something else', true]);
    last().click();
    await page.whenStable();
    expect([...root().querySelectorAll('g-menu button')].map((one) => wordsIn(one)).filter((words) => words.startsWith('Waits'))).toStrictEqual(['Waits for PM', 'Waits for QA', 'Waits no longer for release 2 3 min', 'Waits for something else\u2026']);
    await escapes();
    lies(6, 6, 6);
    resizeWindow();
    await page.whenStable();
    expect(seen()).toStrictEqual([['PM', 'QA', 'release 2'], '\u2026']);
  });

  it('somebody else is written over the terminal. Then the keyboard is with the agent again', async () => {
    await open(cardWith(3));
    await key('Digit2', ALT);
    await pressOn('somebody');
    expect([hasTheField(), wordsIn(find('g-stages section'))]).toStrictEqual([true, 'Whom or what does it wait for? Note it Cancel']);
    await escapes();
    expect([field(), deeds(), inTheTerminal()]).toStrictEqual([null, [], true]);
    await pressOn('somebody');
    await writes('release 2');
    await answers();
    expect([field(), deeds(), note(), inTheTerminal()]).toStrictEqual([null, [{ kind: 'wait-for', terminal: at(3), who: 'release 2', isOver: false }], 'task 3 waits for release 2 Undo Alt+Z', true]);
  });

  it('what the program does not take can be mended there', async () => {
    await open(cardWith(1, 'team/code'));
    await pressOn('\u2026');
    await writes('PM, QA');
    await answers('It waits for one at a time.');
    expect([field()?.value, hasTheField(), note()]).toStrictEqual(['PM, QA', true, 'It waits for one at a time.']);
  });

  it.each([['the board', 'KeyA'], ['another terminal', 'Digit2']])('with the way to %s the question has come to an end, and so has the list of what can be done', async (_, code) => {
    await open(cardWith(1, 'team/code'), cardWith(3, 'team/plan'));
    await pressOn('\u2026');
    await key(code, ALT);
    expect(root().querySelector('g-naming')).toBeNull();
    await key('Digit1', ALT);
    await pressOn('Code');
    await key(code, ALT);
    expect([root().querySelector('g-menu'), field(), deeds()]).toStrictEqual([null, null, []]);
  });
});

it('a press above a terminal is no way to another one: the person is led back from those who have called them', async () => {
  const [first, , third] = GROUP;
  const calls = { ...(third as TerminalView), state: { kind: 'waiting', about: null }, call: 1 } as const;
  await open(cardWith(1, 'team/code'), cardWith(3, 'team/code'));
  await lay([first as TerminalView, calls]);
  await key('KeyJ', ALT);
  await pressOn('PM');
  await answers();
  expect([inFront(), inTheTerminal()]).toStrictEqual(['task 3', true]);
  await lay([first as TerminalView, { ...calls, call: null, turn: waits('PM') }]);
  await key('KeyJ', ALT);
  expect(inFront()).toBe('task 1');
});

describe('the words of a stage above its terminal', () => {
  it('unfold with a press, and with another one they are away. They go as the person has written them', async () => {
    await open(cardWith(1, 'team/plan', { offers: true }));
    expect([button('Tell the agent?').ariaExpanded, field()]).toStrictEqual(['false', null]);
    await pressOn('Tell the agent?');
    expect([button('Tell the agent?').ariaExpanded, field()?.value, hasTheField()]).toStrictEqual(['true', '/plan', true]);
    await pressOn('Tell the agent?');
    expect([field(), inTheTerminal()]).toStrictEqual([null, true]);
    // It lies where somebody is asked for, so only one of them is there.
    await pressOn('\u2026');
    await pressOn('Tell the agent?');
    expect([field()?.value, hasTheField()]).toStrictEqual(['/plan', true]);
    await escapes();
    expect([field(), inTheTerminal()]).toStrictEqual([null, true]);
    await pressOn('Tell the agent?');
    await writes('/plan');
    expect([deeds(), inTheTerminal()]).toStrictEqual([[{ kind: 'put', terminal: at(1), text: '/plan', send: true, waits: 'stage' }], true]);
    await layBoard([cardWith(1, 'team/plan')], [TEAM, BLOG]);
    expect([strip()?.includes('Tell the agent?'), field()]).toStrictEqual([false, null]);
  });

  it('unfold by themselves when the person has moved it there, and the keyboard stays with the agent. Nothing unfolds when its agent has moved it, or when they are somewhere else by then', async () => {
    await open(cardWith(1, 'team/code'));
    await pressOn('Review');
    await answers();
    await layBoard([cardWith(1, 'team/review', { offers: true })], [TEAM, BLOG]);
    expect([field()?.value, hasTheField(), inTheTerminal()]).toStrictEqual(['/review-code', false, true]);
    await pressOn('Tell the agent?');
    expect(field()).toBeNull();
    await layBoard([cardWith(1, 'team/plan', { offers: true, moved: 'by-its-agent' })], [TEAM, BLOG]);
    expect(field()).toBeNull();
    await pressOn('Review');
    await key('KeyA', ALT);
    await key('KeyA', ALT);
    await layBoard([cardWith(1, 'team/review', { offers: true })], [TEAM, BLOG]);
    expect(field()).toBeNull();
  });

  it('wait there when the agent could not hear them yet. They lie over the terminal only when the person wants to see them, and then they can be taken back and changed', async () => {
    await open(cardWith(1, 'team/plan', { offers: true }));
    await pressOn('Tell the agent?');
    await writes('/plan it');
    const waiting = (waitsFor: 'asked' | 'its-turn'): TerminalView => terminal(1, { kind: 'working' }, { toSend: { words: '/plan it', of: 'stage', waitsFor } });
    await lay([waiting('its-turn')]);
    await answers();
    expect([field(), button('Your words wait').title]).toStrictEqual([null, 'It hears this when its turn is over.']);
    await pressOn('Your words wait');
    expect([field()?.value, field()?.readOnly]).toStrictEqual(['/plan it', true]);
    await lay([waiting('asked')]);
    expect([field()?.value, button('Send your words now?').title]).toStrictEqual(['/plan it', 'It has asked something. Send this now?']);
    find('g-stages section button', 'Take it back').click();
    await lay([terminal(1)]);
    await answers();
    expect([field()?.value, field()?.readOnly, hasTheField()]).toStrictEqual(['/plan it', false, true]);
  });

  it('are still there when they have not come to the agent, and it is said why', async () => {
    await open(cardWith(1, 'team/plan', { offers: true }));
    await pressOn('Tell the agent?');
    await writes('/plan it');
    expect([wordsIn(find('g-stages section')), inTheTerminal()]).toStrictEqual(['Tell the agent? Sending\u2026 Not now', true]);
    await answers('Something is begun in the line of the agent already.');
    expect([field()?.value, wordsIn(find('g-stages section'))]).toStrictEqual(['/plan it', 'Tell the agent? Send Not now Something is begun in the line of the agent already.']);
  });

  it('those of the next stage are folded again', async () => {
    await open(cardWith(1, 'team/plan', { offers: true }));
    await pressOn('Tell the agent?');
    await layBoard([cardWith(1, 'team/review', { offers: true })], [TEAM, BLOG]);
    expect([button('Tell the agent?').ariaExpanded, field()]).toStrictEqual(['false', null]);
    await pressOn('Tell the agent?');
    expect(field()?.value).toBe('/review-code');
  });
});

describe('the key that takes something back', () => {
  const closed = (number: number, leftMs: number): LeavingView => ({ address: at(number), name: `task ${number}`, leftMs });
  /** What is said of those that were closed. */
  const told = (): readonly string[] => [...root().querySelectorAll('g-leaving-one')].map((one) => one.textContent.replaceAll(/\s+/gu, ' ').trim().replace('closedUndo', 'closed Undo'));
  const last = async (): Promise<unknown> => { program.forget(); await key('KeyZ', ALT); return program.deeds.at(-1); };

  it('means what has happened the last: a step with a card, or a terminal that was closed', async () => {
    await open(cardWith(1, 'team/plan'));
    await pressOn('Review');
    await answers();
    expect(await last()).toStrictEqual({ kind: 'undo' });
    await answers();
    await pressOn('Code');
    await answers();
    // That one was closed seven seconds ago, and the other one only now.
    await lay(GROUP, { leaving: [closed(8, 3000)] });
    expect([note(), told()]).toStrictEqual(['task 1 is at \u201CCode\u201D Undo Alt+Z', ['task 8 is closed Undo']]);
    expect(await last()).toStrictEqual({ kind: 'undo' });
    await answers();
    await pressOn('Review');
    await answers();
    await vi.advanceTimersByTimeAsync(2000);
    await lay(GROUP, { leaving: [closed(8, 1000), closed(9, 10_000)] });
    expect([note(), told()]).toStrictEqual(['task 1 is at \u201CReview\u201D Undo', ['task 9 is closed Undo Alt+Z', 'task 8 is closed Undo']]);
    expect(await last()).toStrictEqual({ kind: 'bring-back', terminal: at(9) });
  });

  it('a terminal that is closed afterwards is the last step, so nothing is said of the card any more: the button would bring that one back', async () => {
    await open(cardWith(1, 'team/plan'), cardWith(3));
    await pressOn('Review');
    await answers();
    await key('Digit2', ALT);
    expect(note()).toBe('task 1 is at \u201CReview\u201D Undo Alt+Z');
    await key('KeyX', ALT);
    expect([deeds().at(-1), note()]).toStrictEqual([{ kind: 'let-go', terminal: at(3) }, null]);
  });

  it('is for the agent when nobody can read any more what it would take back', async () => {
    await open(cardWith(1, 'team/plan'));
    await pressOn('Review');
    await answers('It has closed by itself.');
    expect([note(), await last()]).toMatchObject(['It has closed by itself.', { kind: 'type' }]);
    await pressOn('Code');
    await answers();
    await vi.advanceTimersByTimeAsync(11_000);
    await page.whenStable();
    expect([note(), await last()]).toMatchObject([null, { kind: 'type' }]);
  });
});

it('the list says at which stage everybody stands, beside what they do', async () => {
  await lay([terminal(1, { kind: 'working' }), terminal(3, { kind: 'idle' }, { note: 'on Friday', works: 'Big, high' }), terminal(4)]);
  await layBoard([cardWith(1, 'team/code'), cardWith(3, 'blog/draft'), cardWith(4)], [TEAM, BLOG]);
  expect([...root().querySelectorAll('g-terminal-list .says')].map((one) => wordsIn(one))).toStrictEqual(['working Code', 'free Draft on Friday Big, high', 'free']);
});
