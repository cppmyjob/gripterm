import type { CardView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOG, SHOP, cardWith, cells, closedCard, layBoard, laneWith, stageWith } from '../testing/board';
import { resizeWindow } from '../testing/browser-parts';
import { wordsIn } from '../testing/files-page';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const TEAM = laneWith('Team', [stageWith('Plan', { say: '/plan', with: { PM: 'answers questions', QA: '' } }), stageWith('Review', { optional: true }), stageWith('Fixes', { backTo: 'plan' }), stageWith('Test', { backTo: 'review', askMe: true }), stageWith('PR', { backTo: 'gone' })], { people: ['PM', 'QA'], widths: { PM: 200 } });
beforeEach(async () => {
  await openPage();
  await lay([terminal(1), terminal(2, { kind: 'waiting', about: null }), terminal(3, undefined, { group: 3 }), terminal(4, { kind: 'waiting', about: null }, { group: 3 })]);
});
afterEach(() => {
  page.destroy();
  vi.restoreAllMocks();
});
const open = async (...lanes: Parameters<typeof layBoard>[1] & object): Promise<void> => {
  await layBoard([cardWith(1, 'team/plan'), cardWith(2, 'team/plan'), cardWith(3, 'team/pr')], lanes);
  await key('KeyA', ALT);
  program.forget();
};
const arranged = (): unknown => program.sent.findLast((letter) => letter.kind === 'arrange-board');
const menu = async (words: string): Promise<void> => { find('g-menu button', words).click(); await page.whenStable(); };
const answers = async (refused: string | null = null): Promise<void> => { program.answer(refused); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };

describe('a lane', () => {
  it('has its stages one below the other, with what the agent is told and who does what there. Lines on the left lead back', async () => {
    await open(TEAM);
    expect([...root().querySelectorAll('.box')].map(wordsIn)).toStrictEqual(['1 Plan + /plan', '2 Review +', '3 Fixes +', '4 Test +', '5 PR +']);
    expect([...root().querySelectorAll<HTMLElement>('.box')].map(({ title }) => title)).toStrictEqual(['Plan: /plan', 'Review. It may be skipped', 'Fixes', 'Test. No agent goes on from here without you', 'PR']);
    expect([[...root().querySelectorAll('.who')].map((one) => one.textContent), [...root().querySelectorAll('.does')].map((one) => [one.textContent, one.classList.contains('part')])]).toStrictEqual([['You', 'PM', 'QA'], [['answers questions', false], ['', true]]]);
    expect([...root().querySelectorAll<HTMLElement>('.back')].map(({ style }) => [style.gridRow, style.marginLeft])).toStrictEqual([['2 / 4', '0px'], ['3 / 5', '4px']]);
    expect([...root().querySelectorAll('.stage')].map((one) => one.className)).toStrictEqual(['stage', 'stage optional', 'stage', 'stage asks-first', 'stage last']);
  });

  it('that nobody can read says why and in which line, and shows how it was before. One that never could shows nothing else', async () => {
    const wrong = { why: 'A comma is missing.', line: 4 };
    await open({ ...TEAM, wrong }, { id: 'new', workflow: null, wrong: { ...wrong, line: null } });
    expect([...root().querySelectorAll('.wrong')].map(wordsIn)).toStrictEqual(['A comma is missing. The board shows it as it was before. team.json cannot be read, line 4.', 'A comma is missing. new.json cannot be read.']);
    expect([[...root().querySelectorAll('g-lane h3')].map((one) => one.textContent), root().querySelectorAll('.table').length, cells(root())[0]]).toStrictEqual([['Team', 'new'], 1, 'team/plan: 1 2']);
  });

  it('of the closed cards at a stage only three are seen, those the person had to do with the last. One line brings the others. Where somebody is waited for it is seen, and so is the chosen one', async () => {
    const MINUTE = 60_000;
    const closed = (number: number, minutes: number, lastMs?: number): CardView => closedCard(number, 'team/plan', { forMs: minutes * MINUTE, ...(lastMs === undefined ? {} : { lastMs }) });
    const waits = { ...closed(16, 90), awaits: [{ who: 'PM', forMs: 1 }] };
    const all = [cardWith(1, 'team/plan'), closed(11, 5), closed(12, 1), closed(13, 4), closed(14, 2), closed(15, 3), waits];
    const seen = (): readonly unknown[] => [cells(root()).filter((cell) => cell.startsWith('team/plan')), root().querySelector('.old')?.textContent.trim() ?? null];
    const presses = async (): Promise<void> => { find('.old button').click(); await page.whenStable(); };
    await open(TEAM);
    await layBoard(all, [TEAM]);
    expect(seen()).toStrictEqual([['team/plan: 1 12* 14* 15*', 'team/plan: 16*'], '2 more closed']);
    await presses();
    expect(seen()).toStrictEqual([['team/plan: 1 11* 12* 13* 14* 15*', 'team/plan: 16*'], 'Only the last closed ones']);
    find('[data-card="13"] .title').focus();
    await presses();
    expect(seen()).toStrictEqual([['team/plan: 1 12* 13* 14* 15*', 'team/plan: 16*'], '1 more closed']);
    // It was put there a moment ago.
    find('[data-card="1"] .title').focus();
    await layBoard(all.map((card) => (card.address.number === 11 ? closed(11, 5, 10) : card)), [TEAM]);
    expect(seen()).toStrictEqual([['team/plan: 1 11* 12* 14*', 'team/plan: 16*'], '2 more closed']);
    await layBoard(all.slice(0, 4), [TEAM]);
    expect(seen()).toStrictEqual([['team/plan: 1 11* 12* 13*'], null]);
  });

  it('is folded to one line that says where everybody is and who waits, and leads there', async () => {
    await open(TEAM, BLOG);
    find('g-lane .fold').click();
    await page.whenStable();
    expect([find('.folded').textContent, wordsIn(find('g-lane .waiting')), arranged()]).toStrictEqual(['Plan 2 · PR 1', '2 wait for you', { kind: 'arrange-board', board: { open: true, folded: ['team'], order: [] } }]);
    find('g-lane .waiting').click();
    await page.whenStable();
    expect([root().querySelector('g-board'), inFront()]).toStrictEqual([null, 'task 2']);
    // Its card is not to be seen, so the board itself has the keyboard.
    await key('KeyA', ALT);
    expect(document.activeElement?.tagName).toBe('G-BOARD');
    find('g-lane .fold').click();
    await page.whenStable();
    expect([find('g-lane .fold').ariaExpanded, root().querySelector('.folded')]).toStrictEqual(['true', null]);
    find('g-lane .fold', '').click();
    await layBoard([cardWith(4, 'team/plan')], [{ ...TEAM, workflow: null }, BLOG]);
    expect(find('.folded').textContent).toBe('No terminals here');
  });

  it('goes up and down among the others, and not beyond them', async () => {
    await open(SHOP, BLOG, TEAM);
    const names = (): readonly (string | null)[] => [...root().querySelectorAll('g-lane h3')].map((one) => one.textContent);
    find('g-lane .dots').click();
    await page.whenStable();
    expect([...root().querySelectorAll('g-menu button')].map((one) => [wordsIn(one), one.ariaDisabled])).toStrictEqual([['Show its file shop.json', 'false'], ['Export\u2026 for somebody else', 'false'], ['Move up', 'true'], ['Move down', 'false'], ['All columns as wide as usual', 'true'], ['Take it off the board its terminals stay', 'false']]);
    await menu('Move down');
    expect(names()).toStrictEqual(['Blog', 'Shop', 'Team']);
    [...root().querySelectorAll<HTMLElement>('g-lane .dots')].at(-1)?.click();
    await page.whenStable();
    await menu('Move up');
    expect([names(), arranged()]).toStrictEqual([['Blog', 'Team', 'Shop'], { kind: 'arrange-board', board: { open: true, folded: [], order: ['blog', 'team', 'shop'] } }]);
  });
});

describe('the edges of the columns', () => {
  const edge = (place: number): HTMLElement => { const found = [...root().querySelectorAll<HTMLElement>('.edge')][place - 1]; if (found === undefined) throw new Error('no edge'); return found; };
  const mouse = async (one: HTMLElement, kind: string, x: number, button = 0): Promise<void> => { one.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, clientX: x, button, pointerId: 1 })); await page.whenStable(); };
  const tracks = (): string => find('.table').style.getPropertyValue('--cols');
  const WIDTHS = [210, 700, 200, 160];
  beforeEach(async () => {
    await open(TEAM);
    root().querySelectorAll('.rail').forEach((one, place) => { Object.defineProperty(one, 'offsetWidth', { value: WIDTHS[place] }); });
  });

  it('are pulled with the mouse, seen at once, and written down when they are let go', async () => {
    await mouse(edge(3), 'pointerdown', 500);
    await mouse(edge(3), 'pointermove', 530);
    expect([tracks().endsWith('minmax(104px, 230px) minmax(104px, 130px)'), program.deeds]).toStrictEqual([true, []]);
    await mouse(edge(3), 'pointerup', 530);
    expect(program.deeds).toStrictEqual([{ kind: 'change-workflow', workflow: 'team', change: { what: 'widths', widths: { PM: 230, QA: 130 } } }]);
    // Until the program has answered it stays as it was pulled, and then it is as the file says. It is let go once.
    edge(3).dispatchEvent(new KeyboardEvent('keyup', { key: 'z', bubbles: true }));
    edge(3).dispatchEvent(new FocusEvent('blur'));
    await mouse(edge(3), 'pointermove', 900);
    expect([tracks().includes('230px'), program.deeds.length]).toStrictEqual([true, 1]);
    await answers();
    expect(tracks()).toContain('200px');
  });

  it('with larger buttons the hand goes a shorter way', async () => {
    program.say({ kind: 'settings', settings: { terminalText: 14, rest: 200, files: { open: false, width: 620 }, markdown: 'text' } });
    await page.whenStable();
    await mouse(edge(3), 'pointerdown', 500);
    await mouse(edge(3), 'pointermove', 530);
    expect(tracks()).toContain('minmax(104px, 215px)');
  });

  it('a press that moves nothing is none, and neither is one of another button or one that is taken away', async () => {
    await mouse(edge(3), 'pointerdown', 500, 2);
    await mouse(edge(3), 'pointermove', 600);
    await mouse(edge(3), 'pointerup', 600);
    await mouse(edge(3), 'pointerdown', 500);
    await mouse(edge(3), 'pointermove', 502);
    await mouse(edge(3), 'pointerup', 502);
    await mouse(edge(3), 'pointerdown', 500);
    await mouse(edge(3), 'pointermove', 600);
    await mouse(edge(3), 'pointercancel', 600);
    expect([program.deeds, tracks()]).toStrictEqual([[], 'minmax(104px, 210px) minmax(236px, 1fr) minmax(104px, 200px) minmax(104px, 160px)']);
  });

  it('go with the arrows too, and two presses bring the usual width back', async () => {
    edge(1).focus();
    // However long a key is held, it is one pull.
    for (let held = 0; held < 25; held += 1) await key('ArrowRight');
    await key('ArrowLeft');
    // The mouse passes over it, and that pulls nothing.
    await mouse(edge(1), 'pointermove', 900);
    expect([program.deeds, tracks().startsWith('minmax(104px, 594px)')]).toStrictEqual([[], true]);
    edge(1).dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
    await answers();
    await key('ArrowUp');
    edge(3).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await answers();
    find('g-lane .dots').click();
    await page.whenStable();
    await menu('All columns');
    expect(program.deeds).toStrictEqual([{ stages: 594 }, { PM: null, QA: null }, { PM: null }].map((widths) => ({ kind: 'change-workflow', workflow: 'team', change: { what: 'widths', widths } })));
  });

  it('where there is no room for columns whatever is with the others stands below the own cards', async () => {
    const lane = find('g-lane');
    const isStacked = async (width: number): Promise<boolean> => { Object.defineProperty(lane, 'clientWidth', { configurable: true, value: width }); resizeWindow(); await page.whenStable(); return find('.table').classList.contains('stacked'); };
    expect([await isStacked(583), await isStacked(584), await isStacked(0)]).toStrictEqual([true, false, false]);
    await press('Board');
  });
});
