import type { CardView, TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardWith, layBoard, laneWith } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const TEAM = laneWith('Team', ['Code', 'Review', 'Test'], { people: ['PM'] });
const BLOG = laneWith('Blog', ['Draft']);
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const main = (over: Partial<TerminalView> = {}): TerminalView => terminal(1, { kind: 'idle' }, { group: 1, ...over });
/** Opened by the agent of the first one. It works. */
const part = (number: number, over: Partial<TerminalView> = {}): TerminalView => terminal(number, { kind: 'working' }, { group: 1, openedBy: 'task 1', opener: 1, isAtWork: true, ...over });
const ASKS: Partial<TerminalView> = { state: { kind: 'waiting', about: null }, call: 1 };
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
  await layBoard(cards, [TEAM, BLOG]);
  await key('KeyA', ALT);
  program.forget();
};
const deeds = (): readonly unknown[] => program.sent.flatMap((letter) => (letter.kind === 'command' && letter.deed.kind !== 'type' ? [letter.deed] : []));
const answers = async (): Promise<void> => { program.answer(); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const note = (): string | null => { const one = root().querySelector('g-note .note'); return one === null ? null : wordsIn(one); };
/** The lines at a stage, and the cards: "1", or "task 2 for task 1" for a line that stands alone. */
const standing = (stage: string): readonly string[] => [...root().querySelectorAll<HTMLElement>(`g-board [data-lane="team"] [data-stage="${stage}"] .own > li > *`)].map((one) => one.dataset.card ?? wordsIn(one).replace(/^.*?(task \d).*?(task \d).*$/u, '$1 for $2'));
const inCard = (number: number): readonly string[] => [...root().querySelectorAll(`g-board [data-lane] [data-card="${number}"] g-part b`)].map((one) => one.textContent);
const alone = (): HTMLElement => find('g-board g-part.alone');

describe('whoever works for a card at another stage', () => {
  it('has a line there, with the name of the work, and the others theirs in the card. A press leads into its terminal', async () => {
    await open([main(), part(2), part(3)], cardWith(1, 'team/code'), cardWith(2, 'team/review'), cardWith(3));
    expect([standing('code'), standing('review'), inCard(1)]).toStrictEqual([['1'], ['task 2 for task 1'], ['task 3']]);
    alone().querySelector('button')?.click();
    await page.whenStable();
    expect([inFront(), root().querySelector('g-board')]).toStrictEqual(['task 2', null]);
  });

  it('has it in the card again when that work is done, when the card stands there too, and when its stage is one of another workflow', async () => {
    await open([main(), part(2), part(3), part(4)], cardWith(1, 'team/code'), cardWith(2, 'team/review'), cardWith(3, 'team/code'), cardWith(4, 'blog/draft'));
    expect(inCard(1)).toStrictEqual(['task 3', 'task 4']);
    await lay([main(), part(2, { state: { kind: 'idle' }, isAtWork: false }), part(3), part(4)]);
    expect([inCard(1), standing('review')]).toStrictEqual([['task 2', 'task 3', 'task 4'], []]);
  });

  it('stays there also when it does nothing, as long as the person was the last who has said so', async () => {
    const rests = (number: number): TerminalView => part(number, { state: { kind: 'idle' }, isAtWork: false });
    await open([main(), rests(2), rests(3)], cardWith(1, 'team/code'), cardWith(2, 'team/review', { isSaid: true }), cardWith(3, 'team/review'));
    expect([standing('review'), inCard(1)]).toStrictEqual([['task 2 for task 1'], ['task 3']]);
  });

  it('stays there while the person puts the card somewhere else', async () => {
    await open([main(), part(2)], cardWith(1, 'team/review'), cardWith(2, 'team/review'));
    expect(standing('review')).toStrictEqual(['1']);
    find('g-board [data-card="1"] .move').click();
    await page.whenStable();
    find('g-menu button', 'Code').click();
    await page.whenStable();
    expect([standing('code'), standing('review')]).toStrictEqual([['1'], ['task 2 for task 1']]);
  });

  it('waits like the cards while the mouse is on its way: a line that comes or goes makes all others move', async () => {
    await open([main(), part(2)], cardWith(1, 'team/code'), cardWith(2, 'team/review'));
    find('g-board').dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    await lay([main(), part(2, { state: { kind: 'idle' }, isAtWork: false }), part(3)]);
    expect([standing('review'), inCard(1)]).toStrictEqual([['task 2 for task 1'], []]);
    vi.advanceTimersByTime(3000);
    await page.whenStable();
    expect([standing('review'), inCard(1)]).toStrictEqual([[], ['task 2', 'task 3']]);
  });

  it('calls the person there, with what it asks, and its card is warm too', async () => {
    await open([main(), part(2, ASKS), part(3, { ...ASKS, call: 2 })], cardWith(1, 'team/code'), cardWith(2, 'team/review'), cardWith(3));
    program.say({ kind: 'words', words: [{ terminal: at(2), words: 'Which account?' }, { terminal: at(3), words: 'And now?' }] });
    await page.whenStable();
    expect([wordsIn(alone()).endsWith('task 1 Which account?'), alone().classList.contains('calls'), find('g-board [data-card="1"]').classList.contains('calls'), wordsIn(find('g-board [data-card="1"] g-part')).endsWith('And now?'), find('header .waiting').textContent]).toStrictEqual([true, true, true, true, expect.stringContaining('2 wait for you')]);
    // Folded the lane says so too, and leads to the first of them.
    find('g-lane .fold').click();
    await page.whenStable();
    expect(find('g-lane .waiting').textContent).toBe('2 wait for you');
  });

  it('is shown together with its card as soon as the mouse is on one of the two', async () => {
    await open([main(), part(2), terminal(4)], cardWith(1, 'team/code'), cardWith(2, 'team/review'), cardWith(4, 'team/code'));
    const isShown = (): readonly boolean[] => [alone().classList.contains('kin'), find('g-board [data-card="1"]').classList.contains('kin'), find('g-board [data-card="4"]').classList.contains('kin')];
    const seen: (readonly boolean[])[] = [];
    for (const [one, what] of [[alone(), 'pointerenter'], [alone(), 'pointerleave'], [find('g-board [data-card="1"]'), 'pointerenter'], [find('g-board [data-card="4"]'), 'pointerenter']] as const) { one.dispatchEvent(new PointerEvent(what)); await page.whenStable(); seen.push(isShown()); }
    expect(seen).toStrictEqual([[true, true, false], [false, false, false], [true, true, false], [false, false, false]]);
  });
});

describe('the card of those others work for', () => {
  it('waits for its agents as long as nobody has to come there, and the list says so too', async () => {
    await open([main({ waitsForIts: true }), part(2)], cardWith(1, 'team/code'), cardWith(2));
    expect([wordsIn(find('g-board [data-card="1"] g-state-of')), find('g-terminal-list .state').textContent]).toStrictEqual(['waits for its agents now', 'waits for its agents']);
    await lay([main({ waitsForIts: true, turn: [{ who: 'PM', forMs: 0 }] }), part(2)]);
    expect(find('g-terminal-list .state').textContent).toBe('waits for PM');
  });

  it('says that it went after them, and goes back with one press', async () => {
    await open([main(), part(2)], cardWith(1, 'team/review', { moved: 'after-its-agents' }), cardWith(2, 'team/review'));
    expect(wordsIn(find('g-board [data-card="1"] .moved'))).toBe('went after its agents Put back');
    find('g-board [data-card="1"] .moved button').click();
    await page.whenStable();
    expect(deeds()).toStrictEqual([{ kind: 'put-back', terminal: at(1) }]);
  });

  it('has only the signs of their states where there is hardly any room, and the mouse tells what they mean', async () => {
    await open([main(), part(2)], cardWith(1, 'team/code', { awaits: [{ who: 'PM', forMs: 0 }] }), cardWith(2));
    const state = find('g-board [data-card="1"] g-part g-state-of');
    expect([wordsIn(find('g-board [data-card="1"] g-part b')), state.title, state.textContent]).toStrictEqual(['task 2', 'working', '']);
  });
});

describe('above the terminal of one that works for another', () => {
  const isAt = (): string | undefined => root().querySelector('g-stages [aria-current=step]')?.textContent;
  const button = (words: string): HTMLButtonElement => find('g-stages nav button', words) as HTMLButtonElement;
  const second = async (): Promise<void> => { await key('Digit1', ALT); await key('Digit1', ALT); program.forget(); };

  it('stands its own stage, and the person can say that it is another one. Whom it waits for is that of the card', async () => {
    await lay([main(), part(2)]);
    await layBoard([cardWith(1, 'team/code'), cardWith(2, 'team/review')], [TEAM, BLOG]);
    expect(isAt()).toBe('Code');
    await second();
    expect([inFront(), isAt(), button('Review').title, button('Test').title]).toStrictEqual(['task 2', 'Review', '\u201Ctask 2\u201D works at this stage', 'Press it if it works at this one']);
    button('Test').click();
    await page.whenStable();
    await answers();
    expect([deeds(), note(), inTheTerminal()]).toStrictEqual([[{ kind: 'place', terminal: at(2), at: { workflow: 'team', stage: 'test' } }], 'task 2 is at \u201CTest\u201D Undo Alt+Z', true]);
  });

  it('a press on the stage where it stands already changes nothing, so there is nothing to take back: the last step is another one', async () => {
    await lay([main(), part(2)]);
    await layBoard([cardWith(1, 'team/code'), cardWith(2, 'team/review')], [TEAM, BLOG], true);
    await second();
    button('Review').click();
    await page.whenStable();
    program.answer(null, null, false);
    await new Promise((resolve) => { setTimeout(resolve); });
    await page.whenStable();
    expect([deeds(), note()]).toStrictEqual([[{ kind: 'place', terminal: at(2), at: { workflow: 'team', stage: 'review' } }], 'task 2 is at \u201CReview\u201D']);
  });

  it('stands that of its card as long as nobody has said so, and the one in no workflow has none', async () => {
    await lay([main(), part(2), part(3)]);
    await layBoard([cardWith(1, 'team/code'), cardWith(2), cardWith(3, 'blog/draft')], [TEAM, BLOG]);
    await second();
    expect(isAt()).toBe('Code');
    // The next one in the group. Its stage is one of another workflow.
    await key('Digit1', ALT);
    expect([inFront(), isAt()]).toStrictEqual(['task 3', 'Code']);
    await layBoard([cardWith(1), cardWith(2), cardWith(3)], [TEAM, BLOG]);
    expect([button('Put on a stage').disabled, button('Put on a stage').title]).toStrictEqual([true, 'This one works for \u201Ctask 1\u201D, and that is in no workflow']);
  });
});

it('a new terminal at a stage can stand below the one in front only when that is in the same workflow', async () => {
  await open([terminal(1), terminal(2)], cardWith(1, 'team/code'), cardWith(2, 'blog/draft'));
  const isOffered = async (stage: string): Promise<boolean> => { find(`[aria-label="New terminal at ${stage}"]`).click(); await page.whenStable(); const box = root().querySelector('input[name=under]'); find('g-new-terminal button', 'Cancel').click(); await page.whenStable(); return box !== null; };
  expect([await isOffered('Review'), await isOffered('Draft')]).toStrictEqual([true, false]);
});
