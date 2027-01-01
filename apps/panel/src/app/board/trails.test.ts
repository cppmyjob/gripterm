import type { CardView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allStandAt, cardWith, layBoard, laneWith, stageWith } from '../testing/board';
import { ALT, find, inFront, key, lay, openPage, page, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const [MINUTE, HOUR] = [60_000, 3_600_000];
const teamWith = (tooOften: number | null): ReturnType<typeof laneWith> => laneWith('Team', [stageWith('Plan', { with: { PM: 'answers questions' } }), 'Code', stageWith('Review', { tooOften }), 'PR'], { people: ['PM', 'QA'] });
const BLOG = laneWith('Blog', ['Draft']);
const stays = (stage: string, ms: number, times = 1, ...waited: readonly { readonly who: string; readonly ms: number }[]): NonNullable<CardView['spent']>[number] => ({ stage, ms, times, waited });
/** It has gone round three times, and is at the review for the fourth. The other one has only begun. */
const ROUND = [stays('plan', 40 * MINUTE, 1, { who: 'PM', ms: 12 * MINUTE }, { who: '', ms: 5 * MINUTE }), stays('code', 85 * MINUTE), stays('review', 49 * MINUTE, 4, { who: 'QA', ms: 2 * HOUR })];
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1, undefined, { group: 1 }), terminal(2), terminal(3), terminal(4, undefined, { group: 1, opener: 1 })]);
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});
const first = (over: Partial<CardView> = {}): CardView => cardWith(1, 'team/review', { spent: ROUND, ...over });
const open = async (one = first(), tooOften: number | null = null): Promise<void> => {
  await layBoard([one, cardWith(2, 'team/code', { spent: [stays('code', 20 * 1000)] }), cardWith(3, 'blog/draft')], [teamWith(tooOften), BLOG]);
  await key('KeyA', ALT);
};
const mouse = async (number: number, what: 'pointerenter' | 'pointerleave'): Promise<void> => { find(`g-board [data-card="${number}"]`).dispatchEvent(new PointerEvent(what)); await page.whenStable(); };
/** "Code 1 h 25 min": every stage that has a time, and * for the one where the card stands. */
const times = (): readonly string[] => [...root().querySelectorAll('g-board .stage.been')].map((one) => `${one.querySelector('.box > b')?.textContent} ${one.querySelector('.spent')?.textContent}${one.classList.contains('now') ? '*' : ''}`);
/** "plan PM 12 min". */
const waited = (): readonly string[] => [...root().querySelectorAll<HTMLElement>('g-board .was')].map((one) => `${one.closest<HTMLElement>('[data-stage]')?.dataset.stage} ${one.closest<HTMLElement>('[data-name]')?.dataset.name} ${one.querySelector('b')?.textContent}`);
const passes = async (ms: number): Promise<void> => { vi.advanceTimersByTime(ms); await page.whenStable(); };

describe('the stages show the way of one card', () => {
  it('that of the chosen one: how long it was there, how often, and for whom the person has waited', async () => {
    await open();
    expect([times(), waited()]).toStrictEqual([['Plan 40 min', 'Code 1 h 25 min', 'Review 49 min \u00D74*'], ['plan PM 12 min', 'review QA 2 h']]);
    // What somebody does there keeps its place below that.
    expect(find('g-board [data-stage="plan"] .was span').textContent).toBe('answers questions');
  });

  it('or that of the one under the mouse, as long as it is there. Another lane shows nothing of it', async () => {
    await open();
    await mouse(2, 'pointerenter');
    expect([times(), waited()]).toStrictEqual([['Code 20 s*'], []]);
    await mouse(2, 'pointerleave');
    await mouse(3, 'pointerenter');
    expect(times()).toStrictEqual([]);
    await mouse(3, 'pointerleave');
    expect(times().length).toBe(3);
  });

  it('a line in a card is a part of that: the way stays while the mouse goes over it', async () => {
    // The other one is the chosen one.
    await key('Digit2', ALT);
    await open();
    expect(times()).toStrictEqual(['Code 20 s*']);
    await mouse(1, 'pointerenter');
    for (const what of ['pointerenter', 'pointerleave']) { find('g-board [data-card="1"] g-part').dispatchEvent(new PointerEvent(what)); await page.whenStable(); }
    expect(times().length).toBe(3);
  });

  it.each<[string, boolean, readonly boolean[]]>([
    ['begins to work at another stage', false, [true]], ['is done at another stage', true, [false]], ['is closed', false, []],
  ])('and it stays when one of its agents %s, as long as the mouse lies there', async (_what, isAtWork, then) => {
    const list = (...all: readonly boolean[]): Parameters<typeof lay>[0] => [terminal(1, { kind: 'idle' }, { group: 1 }), ...all.map((isNow) => terminal(4, { kind: isNow ? 'working' : 'idle' }, { group: 1, opener: 1, openedBy: 'task 1', isAtWork: isNow })), terminal(2)];
    await lay(list(isAtWork));
    await key('Digit2', ALT);
    await layBoard([first(), cardWith(2, 'team/code', { spent: [stays('code', 20 * 1000)] }), cardWith(4, 'team/code')], [teamWith(null)]);
    await key('KeyA', ALT);
    await mouse(1, 'pointerenter');
    await lay(list(...then));
    expect(times()).toStrictEqual(['Plan 40 min', 'Code 1 h 25 min', 'Review 49 min \u00D74*']);
  });

  it('a line that stands apart shows the way of its card, also while that card goes to another stage', async () => {
    await lay([terminal(1, { kind: 'idle' }, { group: 1 }), terminal(4, undefined, { group: 1, opener: 1, openedBy: 'task 1', isAtWork: true }), terminal(2)]);
    await key('Digit2', ALT);
    const stand = async (stage: string): Promise<void> => { await layBoard([first({ at: { workflow: 'team', stage } }), cardWith(2, 'team/code', { spent: [stays('code', 20 * 1000)] }), cardWith(4, 'team/code')], [teamWith(null)]); };
    await stand('review');
    await key('KeyA', ALT);
    find('g-board g-part.alone').dispatchEvent(new PointerEvent('pointerenter'));
    await page.whenStable();
    await stand('pr');
    expect(times()).toStrictEqual(['Plan 40 min', 'Code 1 h 25 min', 'Review 49 min \u00D74']);
  });

  it('whoever comes back to the board sees that of the chosen one, wherever the mouse was when they have left it', async () => {
    await open();
    await mouse(2, 'pointerenter');
    find('g-board [data-card="2"] .title').click();
    await page.whenStable();
    await key('Digit1', ALT);
    await key('KeyA', ALT);
    expect(times().length).toBe(3);
  });

  it('the arrows lead to the next one, and its way is shown although the mouse lies on another', async () => {
    await open();
    const asBefore = allStandAt((one) => ({ x: 10, y: one.dataset.card === '1' ? 200 : 50, width: 100, height: 40 }));
    await mouse(1, 'pointerenter');
    await key('ArrowUp');
    expect(times()).toStrictEqual(['Code 20 s*']);
    asBefore();
  });

  it('and where it stands the time goes on, also of the one it waits for just now', async () => {
    await open(first({ awaits: [{ who: 'release 2', forMs: 3 * MINUTE }, { who: 'QA', forMs: HOUR }] }));
    await passes(5 * MINUTE);
    expect([times(), waited()]).toStrictEqual([['Plan 40 min', 'Code 1 h 25 min', 'Review 54 min \u00D74*'], ['plan PM 12 min', 'plan Other 5 min', 'review QA 2 h 5 min']]);
  });
});

describe('a card that comes again and again', () => {
  const again = (): string | undefined => root().querySelector('g-board [data-card="1"] .again')?.textContent;

  it('is marked from the time on that the person has set for this stage, and never when they have set none', async () => {
    await open(first(), 4);
    expect(again()).toBe('4th time');
    for (const [most, said] of [[3, '4th time'], [5, undefined], [null, undefined]] as const) { await layBoard([first()], [teamWith(most), BLOG]); expect(again()).toBe(said); }
    // In no workflow, and after a start with a list that knows nothing of it, there is nothing to count.
    for (const one of [cardWith(1), first({ spent: undefined })]) { await layBoard([one], [teamWith(2), BLOG]); expect(again()).toBeUndefined(); }
  });
});

describe('above the terminal of a card', () => {
  const hints = (): readonly string[] => [...root().querySelectorAll<HTMLElement>('g-stages ol button')].map((one) => `${one.classList.contains('been') ? '+ ' : ''}${one.title}`);

  it('each stage where it was says how long and how often. One that stands below another has no time of its own', async () => {
    await layBoard([first(), cardWith(4)], [teamWith(null), BLOG]);
    expect(hints()).toStrictEqual(['+ 40 min. Press it to move the terminal to \u201CPlan\u201D', '+ 1 h 25 min. Press it to move the terminal to \u201CCode\u201D', '+ 49 min, 4 times. It is here. Press it for all that can be done with its card', 'Press it to move the terminal to \u201CPR\u201D']);
    // To the first one of the group, and to the next one below it.
    await key('Digit1', ALT);
    await key('Digit1', ALT);
    expect([hints()[0], inFront()]).toStrictEqual(['Press it if it works at this one', 'task 4']);
  });
});
