import type { CardView, TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardWith, layBoard, laneWith, stageWith } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const TEAM = laneWith('Team', ['Plan', stageWith('Test', { askMe: true }), 'PR', 'Demo'], { people: ['QA'] });
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
/** Ready for the next stage, as the program tells it of a terminal. */
const ready = (number: number, over: Partial<TerminalView> = {}): TerminalView => terminal(number, { kind: 'idle' }, { reason: { kind: 'ready', stage: 'PR', isEarlier: false, forMs: 0 }, call: 1, ...over });
const wishes = (number: number, isKnown = false, over: Partial<CardView> = {}): CardView => cardWith(number, 'team/test', { wish: { stage: 'pr', forMs: 0, isKnown }, ...over });
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});
const open = async (terminals: readonly TerminalView[], ...cards: readonly CardView[]): Promise<void> => {
  await lay(terminals);
  await layBoard(cards, [TEAM]);
  await key('KeyA', ALT);
  program.forget();
};
const answers = async (refused: string | null = null): Promise<void> => { program.answer(refused); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const card = (number: number): HTMLElement => find(`g-board [data-lane] [data-card="${number}"]`);
const deeds = (): readonly unknown[] => program.sent.flatMap((letter) => (letter.kind === 'command' && letter.deed.kind !== 'type' ? [letter.deed] : []));
const note = (): string | null => { const one = root().querySelector('g-note .note'); return one === null ? null : wordsIn(one); };
const wish = (number: number): string | null => { const one = card(number).querySelector('g-wish'); return one === null ? null : wordsIn(one); };
const onCard = (number: number, words: string): void => { [...card(number).querySelectorAll('button')].find((one) => one.textContent.trim() === words)?.click(); };
const presses = async (number: number, words: string): Promise<void> => { onCard(number, words); await page.whenStable(); };
/** Not yet: the program tells of the board first, and then that it is done. */
const refuses = async (): Promise<void> => { await presses(1, 'Not yet'); await layBoard([cardWith(1, 'team/test')], [TEAM]); await answers(); };
const has = (): string | undefined => document.activeElement?.closest<HTMLElement>('g-card')?.dataset.card;
const field = (): HTMLInputElement | null => root().querySelector('g-board g-offer input');

describe('a card whose agent asks to go on', () => {
  it('says so as its state, and calls the person. Allow lets it go', async () => {
    await open([ready(1), terminal(2)], wishes(1), cardWith(2, 'team/pr'));
    expect([wordsIn(find('g-board [data-card="1"] g-state-of')), wish(1), card(1).classList.contains('calls'), find('header .waiting').textContent]).toStrictEqual(['ready for PR now', 'Allow Not yet', true, expect.stringContaining('1 waits for you')]);
    await presses(1, 'Allow');
    await answers();
    expect([deeds(), note(), has()]).toStrictEqual([[{ kind: 'let-on', terminal: at(1), stage: 'pr', allowed: true }], 'task 1 may go on to \u201CPR\u201D Undo Alt+Z', '1']);
  });

  it('stays with "Not yet", and there the person says what is missing', async () => {
    await open([ready(1)], wishes(1));
    await refuses();
    await lay([terminal(1)]);
    expect([deeds(), note(), wish(1), wordsIn(card(1)).includes('What is still to be done? Send Not now'), document.activeElement === field(), field()?.value]).toStrictEqual([[{ kind: 'let-on', terminal: at(1), stage: 'pr', allowed: false }], 'task 1 stays at \u201CTest\u201D Undo Alt+Z', null, true, true, '']);
    program.forget();
    (field() as HTMLInputElement).value = 'Try an empty cart too';
    field()?.dispatchEvent(new Event('input', { bubbles: true }));
    await page.whenStable();
    find('g-board g-offer form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    await answers('Something is begun in the line of the agent already.');
    expect([deeds(), field()?.value]).toStrictEqual([[{ kind: 'put', terminal: at(1), text: 'Try an empty cart too', send: true, waits: 'not-yet' }], 'Try an empty cart too']);
    find('g-board g-offer form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    await answers();
    expect(field()).toBeNull();
  });

  it('nothing has to be said there, and at another stage nobody is asked for it any more', async () => {
    await open([ready(1)], wishes(1));
    for (const leaves of [async (): Promise<void> => { await presses(1, 'Not now'); }, async (): Promise<void> => { await layBoard([cardWith(1, 'team/pr')], [TEAM]); }]) {
      await layBoard([wishes(1)], [TEAM]);
      await presses(1, 'Not yet');
      await answers();
      expect(field()).not.toBeNull();
      program.forget();
      await leaves();
      expect([field(), deeds()]).toStrictEqual([null, []]);
    }
  });

  it.each<[string, () => Promise<void>, readonly CardView[]]>([
    ['its agent works again, whoever has told it what', async () => { await lay([terminal(1)]); await lay([terminal(1, { kind: 'working' })]); }, [cardWith(1, 'team/test')]],
    ['its agent asks anew', async () => { await lay([ready(1)]); }, [wishes(1)]],
    ['its terminal is closed', async () => { await lay([terminal(2)]); }, []],
  ])('nobody is asked for what is missing any more as soon as %s', async (_what, happens, cards) => {
    await open([terminal(1, { kind: 'working' }), terminal(2)], wishes(1));
    await refuses();
    // Its turn may still go on for a moment.
    await lay([terminal(1, { kind: 'working' }), terminal(2)]);
    expect(field()).not.toBeNull();
    await happens();
    await layBoard(cards, [TEAM]);
    expect(field()).toBeNull();
    await layBoard([cardWith(1, 'team/test')], [TEAM]);
    expect(field()).toBeNull();
  });

  it('cannot go where the stage is gone, and the person hears that', async () => {
    await open([ready(1)], wishes(1));
    await presses(1, 'Not yet');
    await answers('This stage is not there any more.');
    expect([note(), field()]).toStrictEqual(['This stage is not there any more.', null]);
  });

  it('does not call while it works on, when somebody else has the turn, or when the person has answered in their own words. It can be let on all the same', async () => {
    const working = terminal(1, { kind: 'working' }, { reason: { kind: 'ready', stage: 'PR', isEarlier: false, forMs: 0 } });
    await open([working, ready(2, { call: null, turn: [{ who: 'QA', forMs: 0 }] }), terminal(3)], wishes(1), wishes(2, false, { awaits: [{ who: 'QA', forMs: 0 }] }), wishes(3, true));
    expect([1, 2, 3].map((number) => [wish(number), card(number).classList.contains('calls')])).toStrictEqual([['ready for \u201CPR\u201D Allow Not yet', false], ['ready for \u201CPR\u201D Allow Not yet', false], ['You have written to it since. Only \u201CAllow\u201D lets it go on to \u201CPR\u201D. Allow Not yet', false]]);
  });

  it('asks for nothing any more as soon as the person puts it somewhere else, and goes on asking at the same stage', async () => {
    await open([ready(1), terminal(2)], wishes(1), cardWith(2, 'team/test'));
    card(1).querySelector<HTMLElement>('.move')?.click();
    await page.whenStable();
    find('g-menu button', 'Waits for QA').click();
    await page.whenStable();
    expect(wish(1)).not.toBeNull();
    card(1).querySelector<HTMLElement>('.move')?.click();
    await page.whenStable();
    find('g-menu button', 'Demo').click();
    await page.whenStable();
    expect(wish(1)).toBeNull();
  });
});

describe('a card that its agent has moved', () => {
  const MOVED = { moved: 'by-its-agent' } as const;
  const isSaid = (number: number): boolean => wordsIn(card(number)).includes('moved by its agent Put back');

  it('says so, and goes back with one press', async () => {
    await open([terminal(1)], cardWith(1, 'team/pr', MOVED));
    expect(isSaid(1)).toBe(true);
    await presses(1, 'Put back');
    await answers();
    expect([deeds(), note(), has()]).toStrictEqual([[{ kind: 'put-back', terminal: at(1) }], 'task 1 is where it was Undo Alt+Z', '1']);
  });

  it('says so until the person has looked at it and gone on to another one. When it moves on it says so again', async () => {
    const cards = (where: string): readonly CardView[] => [cardWith(1, where, MOVED), cardWith(2, 'team/plan', MOVED), cardWith(3, 'team/plan')];
    await lay([terminal(1), terminal(2), terminal(3)]);
    await layBoard(cards('team/pr'), [TEAM]);
    await key('KeyA', ALT);
    // The first one is outlined when the board opens. To look at its terminal is no way to another card.
    await key('KeyA', ALT);
    await key('KeyA', ALT);
    expect([isSaid(1), isSaid(2)]).toStrictEqual([true, true]);
    card(3).querySelector<HTMLElement>('.title')?.focus();
    await page.whenStable();
    expect([isSaid(1), isSaid(2)]).toStrictEqual([false, true]);
    const said: boolean[] = [];
    for (const where of ['team/demo', 'team/pr', 'team/pr']) { await layBoard(cards(where), [TEAM]); said.push(isSaid(1)); }
    expect(said).toStrictEqual([true, true, true]);
  });
});

it('a card says that its agent does not know of the board yet: it asks what it can do only at its start', async () => {
  const told = (): string | undefined => root().querySelector('g-board [data-card="1"] .aside')?.textContent;
  await open([terminal(1)], cardWith(1, 'team/test'));
  expect(told()).toBeUndefined();
  await lay([terminal(1, { kind: 'idle' }, { knowsBoard: false })]);
  expect(told()).toBe('Its agent hears of the board when it is started again');
  // Somebody else has the turn there, and it is small.
  await layBoard([cardWith(1, 'team/test', { awaits: [{ who: 'QA', forMs: 0 }] })], [TEAM]);
  expect(told()).toBeUndefined();
});

describe('an agent that has not heard yet that it may go on', () => {
  const on = (over: Partial<TerminalView>): TerminalView => terminal(1, { kind: 'idle' }, { mayGo: true, hears: 'after-its-turn', ...over });
  const listed = (): string => find('g-terminal-list .hears').textContent;

  it('is said so in its card and in the list, and when it hears that', async () => {
    await open([on({ state: { kind: 'working' } })], cardWith(1, 'team/pr'));
    expect([wordsIn(card(1)).includes('\u201CAllow\u201D on its way'), listed()]).toStrictEqual([true, '\u201CAllow\u201D on its way']);
    await lay([on({ hears: 'after-your-word', forMs: 9000 })]);
    expect(listed()).toBe('\u201CAllow\u201D waits for your next word');
    await lay([on({ state: { kind: 'stopped', code: 0, why: null }, mail: [{ from: 2, words: 'x' }], owed: [{ from: 3, answer: 'passed' }] })]);
    // The card says only what was done with it.
    expect([listed(), wordsIn(card(1)).includes('\u201CAllow\u201D waits until it goes on')]).toStrictEqual(['\u201CAllow\u201D, 1 answer, and 1 message wait until it goes on', true]);
  });
});

describe('above its terminal', () => {
  const strip = (): string => wordsIn(find('g-stages nav'));
  const tell = (): HTMLElement => find('g-stages .tell');
  const unfolds = async (): Promise<void> => { tell().click(); await page.whenStable(); };
  const unfolded = (): string | null => { const one = root().querySelector('g-stages section'); return one === null ? null : wordsIn(one); };

  it('a button says what its agent is ready for, and a press unfolds what the person can say to that', async () => {
    await lay([ready(1)]);
    await layBoard([wishes(1)], [TEAM]);
    program.forget();
    expect([strip(), tell().classList.contains('calls'), unfolded()]).toStrictEqual(['Team Plan Test PR Demo ready for PR Waits for QA \u2026', true, null]);
    await unfolds();
    expect([unfolded(), document.activeElement?.textContent]).toStrictEqual(['Nobody goes on from \u201CTest\u201D without you. Allow Not yet', 'Allow']);
    await press('Not yet');
    await answers();
    await layBoard([cardWith(1, 'team/test')], [TEAM]);
    // What is missing they write where they write to the agent anyway.
    expect([deeds(), note(), unfolded(), inTheTerminal()]).toStrictEqual([[{ kind: 'let-on', terminal: at(1), stage: 'pr', allowed: false }], 'task 1 stays at \u201CTest\u201D Undo Alt+Z', null, true]);
  });

  it('takes nothing away from somebody who writes there what the stage has to say', async () => {
    await lay([terminal(1)]);
    await layBoard([cardWith(1, 'team/test', { offers: true })], [laneWith('Team', ['Plan', stageWith('Test', { askMe: true, say: '/test' }), 'PR'])]);
    await press('Tell the agent?');
    await lay([ready(1)]);
    await layBoard([wishes(1, false, { offers: true })], [laneWith('Team', ['Plan', stageWith('Test', { askMe: true, say: '/test' }), 'PR'])]);
    expect([strip(), unfolded(), document.activeElement?.closest('g-offer') !== null]).toStrictEqual(['Team Plan Test PR ready for PR Tell the agent? Waits for somebody\u2026', 'Tell the agent? Send Not now', true]);
    await unfolds();
    expect(unfolded()).toBe('Nobody goes on from \u201CTest\u201D without you. Allow Not yet');
  });

  it('that button calls nobody when the terminal does not, and is no matter of one that stands below', async () => {
    const two = [terminal(1, { kind: 'idle' }, { group: 1 }), terminal(2, { kind: 'idle' }, { group: 1, openedBy: 'task 1', opener: 1 })];
    await lay(two);
    await layBoard([wishes(1, true)], [TEAM]);
    expect([tell().classList.contains('calls'), root().querySelector('g-terminal-list .offer')]).toStrictEqual([false, null]);
    await unfolds();
    expect(unfolded()).toBe('You have written to it since. Only \u201CAllow\u201D lets it go on to \u201CPR\u201D. Allow Not yet');
    await key('Digit1', ALT);
    await key('Digit1', ALT);
    expect([strip(), unfolded()]).toStrictEqual(['Team Plan Test PR Demo Waits for QA \u2026', null]);
  });
});
