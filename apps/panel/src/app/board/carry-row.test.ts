import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOG, SHOP, cardWith, layBoard, laneWith, stageWith, standsAt } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const TEAM = laneWith('Team', ['Plan', 'Code', stageWith('Fixes', { backTo: 'code' }), 'PR']);
const HIGH = 40;
/** The pictures of the browser, one after the other, when the test wants them. */
let pictures: FrameRequestCallback[] = [];
/** The workflows lie one below the other, each as high as its name. */
const lie = (...lanes: readonly string[]): void => { for (const [place, lane] of lanes.entries()) standsAt(find(`g-lane[data-lane="${lane}"]`), [16, 100 + place * 50, 900, HIGH]); };
beforeEach(async () => {
  pictures = [];
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((draw) => { pictures.push(draw); return 0; });
  await openPage();
  await lay([terminal(1)]);
  await layBoard([cardWith(1, 'team/code')], [SHOP, TEAM, BLOG]);
  await key('KeyA', ALT);
  program.forget();
  standsAt(find('g-board .rolls'), [0, 0, 1000, 600]);
  lie('shop', 'team', 'blog');
});
afterEach(() => {
  page.destroy();
  vi.restoreAllMocks();
});

const mouse = (kind: string, y: number, over: PointerEventInit = {}): PointerEvent => new PointerEvent(kind, { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', clientX: 50, clientY: y, ...over });
const takes = async (selector: string, y: number, over: PointerEventInit = {}): Promise<void> => { find(selector).dispatchEvent(mouse('pointerdown', y, over)); await page.whenStable(); };
const moves = async (y: number): Promise<void> => { globalThis.dispatchEvent(mouse('pointermove', y)); await page.whenStable(); };
const letsGo = async (): Promise<void> => { globalThis.dispatchEvent(mouse('pointerup', 0)); await page.whenStable(); };
/** What the mouse has, where the line lies between two rows, and how many workflows are as high as their names only. */
const seen = (): readonly unknown[] => [root().querySelector('.held')?.textContent ?? null, root().querySelector<HTMLElement>('.gap.row')?.style.top ?? null, root().querySelectorAll('g-lane.small').length];
const NOTHING = [null, null, 0];
const order = (): unknown => program.sent.flatMap((letter) => (letter.kind === 'arrange-board' ? [letter.board.order] : [])).at(-1);
const names = (): readonly string[] => [...root().querySelectorAll('g-lane h3')].map((one) => one.textContent);
/** The workflow of the team is changed, and its stages lie one below the other. */
async function changesIt(): Promise<void> {
  find('g-lane[data-lane="team"] button', 'Edit').click();
  await page.whenStable();
  for (const [place, stage] of ['plan', 'code', 'fixes', 'pr'].entries()) standsAt(find(`g-edited-lane [data-row="${stage}"]`), [30, 200 + place * 50, 800, HIGH]);
}

describe('a workflow', () => {
  it('is carried by the line with its name. All of them are small then, a line lies where it would come to stand, and there it is when it is let go', async () => {
    await takes('g-lane[data-lane="blog"] h3', 215);
    await moves(211);
    expect(seen()).toStrictEqual(NOTHING);
    await moves(110);
    expect([seen(), find('g-lane[data-lane="blog"]').classList.contains('lifted')]).toStrictEqual([['Blog', '93.5px', 3], true]);
    await moves(160);
    expect(seen()).toStrictEqual(['Blog', '143.5px', 3]);
    // There it stands already.
    await moves(190);
    expect(seen()).toStrictEqual(['Blog', null, 3]);
    await moves(110);
    await letsGo();
    expect([seen(), order(), names()]).toStrictEqual([NOTHING, ['blog', 'shop', 'team'], ['Blog', 'Shop', 'Team']]);
    lie('blog', 'shop', 'team');
    await takes('g-lane[data-lane="blog"] h3', 110);
    await moves(400);
    expect(seen()).toStrictEqual(['Blog', '243.5px', 3]);
    await letsGo();
    expect(names()).toStrictEqual(['Shop', 'Team', 'Blog']);
  });

  it('stays where it was with Escape, and the board is where the person had rolled it', async () => {
    const rolls = find('g-board .rolls');
    rolls.scrollTop = 120;
    await takes('g-lane[data-lane="blog"] h3', 215);
    await moves(110);
    rolls.scrollTop = 0;
    await key('Escape');
    await letsGo();
    expect([seen(), rolls.scrollTop, order(), names()]).toStrictEqual([NOTHING, 120, undefined, ['Shop', 'Team', 'Blog']]);
  });

  it('let go before anything was drawn it is where it was, and no line stays there', async () => {
    await takes('g-lane[data-lane="blog"] h3', 215);
    globalThis.dispatchEvent(mouse('pointermove', 110));
    globalThis.dispatchEvent(mouse('pointerup', 110));
    await page.whenStable();
    expect([seen(), order()]).toStrictEqual([NOTHING, undefined]);
    await takes('g-lane[data-lane="blog"] h3', 215);
    await moves(110);
    expect(seen()).toStrictEqual(['Blog', '93.5px', 3]);
  });

  it('rolls the board on near its edge, and the line goes along', async () => {
    const rolls = find('g-board .rolls');
    await takes('g-lane[data-lane="shop"] h3', 110);
    await moves(580);
    const before = [rolls.scrollTop, seen()];
    standsAt(find('g-lane[data-lane="blog"]'), [16, 500, 900, HIGH]);
    pictures.at(-1)?.(0);
    await page.whenStable();
    expect([before, [rolls.scrollTop, seen()]]).toStrictEqual([[9, ['Shop', '243.5px', 3]], [18, ['Shop', '543.5px', 3]]]);
  });

  it('is not taken by its buttons, with a finger or with the other button of the mouse, and not when it is the only one', async () => {
    const taken: unknown[] = [];
    const tries = async (selector: string, over: PointerEventInit = {}): Promise<void> => { await takes(selector, 215, over); await moves(110); taken.push(seen()[0]); await key('Escape'); };
    await tries('g-lane[data-lane="blog"] h3');
    await tries('g-lane[data-lane="blog"] .dots');
    await tries('g-lane[data-lane="blog"] h3', { pointerType: 'touch' });
    await tries('g-lane[data-lane="blog"] h3', { button: 2 });
    await layBoard([], [BLOG]);
    await tries('g-lane[data-lane="blog"] h3');
    expect([taken, find('g-lane header').classList.contains('goes')]).toStrictEqual([['Blog', null, null, null, null], false]);
  });

  it('that is changed just now keeps what is begun in it while another one is carried, and is not taken itself', async () => {
    await changesIt();
    const field = (): HTMLInputElement => find('g-edited-lane [aria-label="Name of stage 1"]') as HTMLInputElement;
    const before = field();
    before.value = 'Think';
    await takes('g-edited-lane header p', 160);
    await moves(110);
    expect(seen()).toStrictEqual(NOTHING);
    await takes('g-lane[data-lane="blog"] h3', 215);
    await moves(110);
    await letsGo();
    expect([field() === before, field().value, order()]).toStrictEqual([true, 'Think', ['blog', 'shop', 'team']]);
  });
});

describe('a stage of a workflow that is changed', () => {
  const note = (): string | null => { const one = root().querySelector('g-board .note'); return one === null ? null : wordsIn(one); };
  const answers = async (): Promise<void> => { program.answer(); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
  const moved = (stage: string, before: string | null): object => ({ kind: 'change-workflow', workflow: 'team', change: { what: 'move-stage', stage, before } });

  it('is carried by its number, or by an empty place of its row, and goes before the one below the mouse', async () => {
    await changesIt();
    await takes('g-edited-lane [data-row="pr"] .num', 360);
    await moves(205);
    expect([seen(), find('g-edited-lane [data-row="pr"]').classList.contains('lifted')]).toStrictEqual([['PR', '193.5px', 0], true]);
    await letsGo();
    await answers();
    expect([program.deeds, note()]).toStrictEqual([[moved('pr', 'plan')], null]);
    await takes('g-edited-lane [data-row="plan"] .words', 220);
    await moves(400);
    await letsGo();
    expect(program.deeds.at(-1)).toStrictEqual(moved('plan', null));
  });

  it('nobody goes back to one that comes after it then. That is said, whether it was carried or has gone with an arrow', async () => {
    await changesIt();
    const LOST = '\u201CFixes\u201D does not go back to \u201CCode\u201D any more: that comes after it now';
    await takes('g-edited-lane [data-row="code"] .num', 260);
    await moves(400);
    await letsGo();
    await answers();
    expect([program.deeds, note()]).toStrictEqual([[moved('code', null)], expect.stringContaining(LOST)]);
    find('g-edited-lane [aria-label="Move Fixes up"]').click();
    await answers();
    expect([program.deeds.at(-1), note()]).toStrictEqual([moved('fixes', 'code'), expect.stringContaining(LOST)]);
  });

  it('is not carried by a field, where somebody writes and marks, and a press on its number is nothing', async () => {
    await changesIt();
    await takes('g-edited-lane [data-row="pr"] input', 360);
    await moves(205);
    expect(seen()).toStrictEqual(NOTHING);
    await letsGo();
    await takes('g-edited-lane [data-row="pr"] .num', 360);
    await letsGo();
    expect(program.deeds).toStrictEqual([]);
    await takes('g-edited-lane [data-row="pr"] .num', 360);
    await moves(205);
    expect(seen()[0]).toBe('PR');
  });
});
