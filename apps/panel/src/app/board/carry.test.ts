import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allStandAt, cardWith, cells, closedCard, layBoard, standsAt } from '../testing/board';
import { ALT, find, key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
/** The pictures of the browser, one after the other, when the test wants them. */
let pictures: FrameRequestCallback[] = [];
let under: Element | null = null;
beforeEach(async () => {
  pictures = [];
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((draw) => { pictures.push(draw); return 0; });
  Object.assign(document, { elementFromPoint: () => under });
  await openPage();
  await lay([terminal(1), terminal(2), terminal(3)]);
  await layBoard([cardWith(1, 'shop/plan'), cardWith(2, 'shop/code'), cardWith(3)]);
  await key('KeyA', ALT);
  program.forget();
  standsAt(find('g-board .rolls'), [0, 0, 1000, 600]);
  standsAt(find('[data-stage=plan]'), [0, 90, 1000, 80]);
  standsAt(find('[data-stage=code]'), [0, 170, 1000, 120]);
  standsAt(find('g-card[data-card="1"]'), [100, 100, 200, 60]);
  under = find('[data-stage=code] [data-cell]');
  standsAt(find('g-card[data-card="2"]'), [100, 200, 200, 60]);
});
afterEach(() => {
  page.destroy();
  vi.restoreAllMocks();
});

const mouse = (kind: string, x: number, y: number, over: PointerEventInit = {}): PointerEvent => new PointerEvent(kind, { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', clientX: x, clientY: y, ...over });
const takes = async (number: number, over: PointerEventInit = {}): Promise<void> => { find(`g-card[data-card="${number}"] .title`).dispatchEvent(mouse('pointerdown', 110, 110, over)); await page.whenStable(); };
const moves = async (x: number, y: number): Promise<void> => { globalThis.dispatchEvent(mouse('pointermove', x, y)); await page.whenStable(); };
const letsGo = async (): Promise<void> => { globalThis.dispatchEvent(mouse('pointerup', 0, 0)); await page.whenStable(); };
const ghost = (): string | null => { const one = root().querySelector<HTMLElement>('g-card.ghost'); return one === null ? null : `${one.style.left} ${one.style.top} ${one.style.width}`; };
const hot = (): readonly string[] => [...root().querySelectorAll('g-board .hot')].map((one) => one.className);
/** What was asked of the program about the cards. */
const placed = (): readonly unknown[] => program.deeds;

describe('a card in the hand', () => {
  it('goes with the mouse, the stage below it and the place between the cards are shown, and where it is let go it stands', async () => {
    await takes(1);
    await moves(113, 112);
    expect(ghost()).toBeNull();
    await moves(140, 210);
    expect([ghost(), hot(), find('g-card[data-card="1"]').classList.contains('lifted'), find('.gap').style.top]).toStrictEqual(['130px 200px 200px', ['stage hot', 'cards own hot'], true, '195px']);
    await letsGo();
    expect([ghost(), hot(), cells(root()), placed()]).toStrictEqual([null, [], ['shop/code: 1 2', '-: 3'], [{ kind: 'place', terminal: at(1), at: { workflow: 'shop', stage: 'code' }, before: at(2), who: null }]]);
  });

  it('to let go is no press: it leads into no terminal, and the next press does', async () => {
    await takes(1);
    await moves(140, 210);
    await letsGo();
    const card = find('g-card[data-card="1"]');
    const press = async (): Promise<void> => { card.dispatchEvent(mouse('pointerdown', 0, 0)); card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); await page.whenStable(); };
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await page.whenStable();
    expect(root().querySelector('g-board')).not.toBeNull();
    await new Promise((resolve) => { setTimeout(resolve); });
    await press();
    expect(root().querySelector('g-board')).toBeNull();
  });

  it('Escape puts it back, and to let go of the button then is no press', async () => {
    const card = find('g-card[data-card="1"]');
    await takes(1);
    await moves(125, 112);
    await key('Escape');
    card.dispatchEvent(mouse('pointerup', 125, 112));
    card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await page.whenStable();
    expect([root().querySelector('g-board') !== null, placed()]).toStrictEqual([true, []]);
  });

  it('a key that leads away from the board puts it back', async () => {
    await takes(1);
    await moves(140, 210);
    await key('Digit2', ALT);
    await letsGo();
    expect([root().querySelector('g-board'), placed()]).toStrictEqual([null, []]);
  });

  it('Escape puts it back, and so does whatever takes the mouse away. Without a card in the hand Escape is for others', async () => {
    await takes(1);
    await key('Escape');
    await moves(140, 210);
    await key('Escape');
    expect(ghost()).toBeNull();
    await letsGo();
    await takes(1);
    await moves(140, 210);
    globalThis.dispatchEvent(mouse('pointercancel', 0, 0));
    await letsGo();
    expect([ghost(), placed(), cells(root())[0]]).toStrictEqual([null, [], 'shop/plan: 1']);
  });

  it('beside the lanes it goes nowhere, and into no workflow it goes below', async () => {
    under = document.body;
    await takes(1);
    await moves(140, 210);
    await letsGo();
    expect(placed()).toStrictEqual([]);
    under = find('.loose');
    await takes(1);
    await moves(140, 210);
    expect(hot()).toStrictEqual(['hot']);
    await letsGo();
    expect(placed()).toStrictEqual([{ kind: 'place', terminal: at(1), at: null, before: null }]);
  });

  it('a closed one cannot go into no workflow: that place is not shown as one, the card stays, and the program says why', async () => {
    await layBoard([closedCard(1, 'shop/plan')]);
    await lay([terminal(2), terminal(3)]);
    under = find('.loose');
    await takes(1);
    await moves(140, 210);
    expect([ghost() === null, hot()]).toStrictEqual([false, []]);
    await letsGo();
    expect([cells(root())[0], placed()]).toStrictEqual(['shop/plan: 1*', [{ kind: 'place', terminal: at(1), at: null, before: null }]]);
  });

  it('a press is no way, and neither is another button or a finger, which rolls the board', async () => {
    await takes(1);
    await letsGo();
    await takes(1, { button: 2 });
    await moves(300, 300);
    await takes(1, { pointerType: 'touch' });
    await moves(300, 300);
    find('g-card[data-card="1"] .move').dispatchEvent(mouse('pointerdown', 0, 0));
    await moves(300, 300);
    expect([ghost(), placed()]).toStrictEqual([null, []]);
  });

  it('near an edge the board rolls on, also while the mouse rests there, and stops when the card is let go', async () => {
    const rolls = find('g-board .rolls');
    const draw = async (): Promise<void> => { for (const one of pictures.splice(0)) one(0); await page.whenStable(); };
    await takes(1);
    await moves(140, 590);
    await draw();
    await draw();
    expect(rolls.scrollTop).toBe(27);
    await moves(140, 10);
    await draw();
    expect(rolls.scrollTop).toBe(18);
    await moves(140, 300);
    await draw();
    expect(rolls.scrollTop).toBe(18);
    await letsGo();
    await draw();
    expect([rolls.scrollTop, pictures.length]).toStrictEqual([18, 0]);
  });

  it('nobody else moves a card meanwhile, and one that is carried when the board goes is let go', async () => {
    await takes(1);
    await moves(140, 210);
    await layBoard([cardWith(2, 'shop/pr'), cardWith(1, 'shop/plan'), cardWith(3)]);
    expect(cells(root())).toStrictEqual(['shop/plan: 1', 'shop/code: 2', '-: 3']);
    page.destroy();
    await letsGo();
    expect(placed()).toStrictEqual([]);
  });
});

it('a card that stands somewhere else now goes there before the eyes, and nothing moves for a person who does not want that', async () => {
  const ways: unknown[] = [];
  Object.assign(HTMLElement.prototype, { animate(this: HTMLElement, [from]: readonly { readonly transform: string }[]) { ways.push([this.dataset.card, from?.transform]); } });
  const HEIGHTS: Readonly<Record<string, number>> = { plan: 10, code: 110 };
  const asBefore = allStandAt((one) => {
    const [lane, stage] = [one.closest<HTMLElement>('[data-lane]')?.dataset.lane, one.closest<HTMLElement>('[data-stage]')?.dataset.stage ?? ''];
    return { x: 10, y: lane === 'shop' ? HEIGHTS[stage] ?? 0 : 300, width: 10, height: 10 };
  });
  await layBoard([cardWith(1, 'shop/plan'), cardWith(2, 'shop/code'), cardWith(3, 'shop/code')]);
  expect(ways).toStrictEqual([['3', 'translate(0px, 190px)']]);
  await layBoard([cardWith(1, 'shop/plan'), cardWith(3, 'shop/plan'), cardWith(2, 'shop/code')]);
  expect(ways.slice(1)).toStrictEqual([['3', 'translate(0px, 100px)']]);
  Object.assign(globalThis, { matchMedia: () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }) });
  await layBoard([cardWith(1, 'shop/code'), cardWith(3, 'shop/plan'), cardWith(2, 'shop/code')]);
  asBefore();
  expect(ways.length).toBe(2);
});
