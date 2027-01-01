import type { BoardLetter, CardView, LaneView, WorkflowView } from '@gripterm/protocol';
import { find, page, program, root as onPage } from './open-page';

type StageView = WorkflowView['stages'][number];

/** Stages by their names, or with what is not as usual about them. */
export const stageWith = (name: string, over: Partial<StageView> = {}): StageView => ({ id: name.toLowerCase(), name, say: '', optional: false, backTo: null, tooOften: null, askMe: false, with: {}, ...over });
export const laneWith = (name: string, stages: readonly (StageView | string)[], over: Partial<WorkflowView> = {}): LaneView => ({ id: name.toLowerCase(), wrong: null, workflow: { name, agentsMove: true, people: [], widths: {}, stages: stages.map((one) => (typeof one === 'string' ? stageWith(one) : one)), ...over } });
export const SHOP = laneWith('Shop', ['Plan', 'Code', 'Review', 'PR']);
export const BLOG = laneWith('Blog', ['Draft', 'Publish']);

/** Where a terminal stands: "shop/code", or nothing for no workflow. */
export function cardWith(number: number, where = '', over: Partial<CardView> = {}): CardView {
  const [workflow = '', stage = ''] = where.split('/');
  return { address: { machine: 'home', number }, at: where === '' ? null : { workflow, stage }, isGone: false, awaits: [], offers: false, closed: null, ...over };
}
export const closedCard = (number: number, where: string, over: Partial<NonNullable<CardView['closed']>> = {}): CardView => cardWith(number, where, { closed: { name: `closed ${number}`, agent: 'first', note: null, forMs: 0, isLost: false, ...over } });

/** The program tells what is on the board. Nothing in one letter is the same thing as in the one before. */
export async function layBoard(cards: readonly CardView[], lanes: readonly LaneView[] = [SHOP, BLOG], canUndo = false): Promise<void> {
  const letter: BoardLetter = { kind: 'board', lanes, cards, canUndo };
  program.say(structuredClone(letter));
  await page.whenStable();
}

/** Every card in its cell: its number, and * for a closed one. */
export const cells = (root: HTMLElement): readonly string[] => [...root.querySelectorAll<HTMLElement>('g-board [data-cell]')].map((cell) => {
  const [lane, stage] = [cell.closest<HTMLElement>('[data-lane]')?.dataset.lane ?? '', cell.closest<HTMLElement>('[data-stage]')?.dataset.stage];
  const cards = [...cell.querySelectorAll<HTMLElement>('g-card')].map((card) => `${card.dataset.card}${card.classList.contains('closed') ? '*' : ''}`);
  return cards.length === 0 ? '' : `${stage === undefined ? '-' : `${lane}/${stage}`}: ${cards.join(' ')}`;
}).filter((one) => one !== '');

/** Everything on the page has a place on the screen, until what this gives back is called. */
export function allStandAt(where: (one: HTMLElement) => DOMRectInit): () => void {
  // The real one belongs to every element, not only to those of HTML, and is there again without this one.
  Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', { configurable: true, writable: true, value(this: HTMLElement) { return DOMRect.fromRect(where(this)); } });
  return () => { Reflect.deleteProperty(HTMLElement.prototype, 'getBoundingClientRect'); };
}

/** A stage as wide as a screen, one cell in it, and the others far away. */
const STAGE = { left: 0, width: 1000 };
const CELL = { left: 400, width: 200 };
const AWAY = { left: 2000, width: 0 };
const HIGH = 100;
/** Where the mouse takes a card, where it lets it go, and how far down. */
const MOUSE = { takes: 10, lets: 450, y: 50 };
const mouse = (kind: string, x: number): PointerEvent => new PointerEvent(kind, { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', clientX: x, clientY: MOUSE.y });
/** The mouse has taken this card and is above that cell with it: a stage, and in whose column. */
export async function carries(number: number, stage: string, who: string): Promise<void> {
  const all = [...onPage().querySelectorAll<HTMLElement>('g-lane [data-cell]')];
  const cell = all.find((one) => one.dataset.cell === who && one.closest<HTMLElement>('[data-stage]')?.dataset.stage === stage);
  Object.assign(document, { elementFromPoint: () => cell ?? null });
  const lies = (one: Element, { left, width }: typeof CELL): void => { standsAt(one, [left, 0, width, HIGH]); };
  lies(find(`g-lane [data-stage="${stage}"]`), STAGE);
  for (const one of all) lies(one, one === cell ? CELL : AWAY);
  find(`g-board [data-lane] [data-card="${number}"] .title`).dispatchEvent(mouse('pointerdown', MOUSE.takes));
  await movesTo(MOUSE.lets);
}
/** From left to right, at the height of the stage. */
export async function movesTo(x: number): Promise<void> { globalThis.dispatchEvent(mouse('pointermove', x)); await page.whenStable(); }
export async function letsGo(): Promise<void> { globalThis.dispatchEvent(mouse('pointerup', MOUSE.lets)); await page.whenStable(); }

/** Something on the page has a place on the screen: left, top, width and height. */
export function standsAt(one: Element, [left, top, width, height]: readonly [number, number, number, number]): void {
  one.getBoundingClientRect = (): DOMRect => DOMRect.fromRect({ x: left, y: top, width, height });
}
