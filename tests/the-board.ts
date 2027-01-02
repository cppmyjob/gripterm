import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Trail } from '../packages/core/src';
import type { OpenedWindow } from './window.ts';

/** Two workflows, as a person would write their files. */
const WORKFLOWS = {
  shop: {
    version: 1, name: 'Shop', people: ['PM', 'QA'],
    stages: [
      { name: 'Plan', say: '/propose', with: { PM: 'answers questions' } }, { name: 'Code' }, { name: 'Review', say: '/review-code' }, { name: 'Fixes', optional: true, backTo: 'review' },
      { name: 'Test', askMe: true, with: { QA: 'tests it' } }, { name: 'PR' }, { name: 'Demo' }, { name: 'Production' },
    ],
  },
  writing: { version: 1, name: 'Blog post', stages: [{ name: 'Outline' }, { name: 'Draft' }, { name: 'Facts', backTo: 'draft' }, { name: 'Publish' }] },
};

/** A terminal of the last time: where it stood, "shop/code", or nothing for no workflow. One that has ended starts no program, and of a closed one only its card is left. */
export interface Left {
  readonly name: string;
  readonly at?: string;
  readonly is: 'closed' | 'ended' | 'running';
  /** How long it was where. */
  readonly trail?: Trail;
}

/** What lies on the disk when the window opens. The terminals have the numbers from 1 up. */
export function leaveOnDisk({ data, folder, agent }: { readonly data: string; readonly folder: string; readonly agent: string }, all: readonly Left[]): void {
  mkdirSync(path.join(data, 'workflows'), { recursive: true });
  for (const [id, workflow] of Object.entries(WORKFLOWS)) writeFileSync(path.join(data, 'workflows', `${id}.json`), `${JSON.stringify(workflow, null, 2)}\n`);
  const kept = all.map(({ name, at, is, trail }, place) => {
    const [workflow = '', stage = ''] = at?.split('/') ?? [];
    return { is, card: { number: place + 1, name, written: { name, at: 1, conversation: null, isKnown: true }, agent, folder, conversation: null, stands: { at: at === undefined ? null : { workflow, stage }, ...(trail === undefined ? {} : { trail }) } } };
  });
  writeFileSync(path.join(data, 'desk.json'), JSON.stringify({
    version: 1, nextNumber: all.length + 1,
    terminals: kept.filter(({ is }) => is !== 'closed').map(({ is, card }) => ({ ...card, running: is === 'running' })),
    closed: kept.filter(({ is }) => is === 'closed').map(({ card }) => ({ ...card, closedAt: Date.now() - CLOSED_AGO_MS })),
    order: kept.map(({ card }) => card.number),
  }));
}
export const fileOf = (data: string, workflow: string): { readonly widths?: Readonly<Record<string, number>>; readonly stages: readonly { readonly name: string }[] } => JSON.parse(readFileSync(path.join(data, 'workflows', `${workflow}.json`), 'utf8')) as ReturnType<typeof fileOf>;

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
/** So long ago a card was closed that is left on the disk. */
const CLOSED_AGO_MS = 60_000;
/** On the name of a card, a little further, where a hand has lifted it, and from the corner of a stage or of another card. */
const ON_THE_NAME = { x: 10, y: 8 };
const LIFTED = { x: 26, y: 18 };
const FROM_THE_END = { x: 20, y: 8 };
const BEFORE = { x: 14, y: -4 };
/** So often a person looks where it would go. Where it stands already nobody shows them anything. */
const LOOKS = 5;
/** Where a carried card is let go: at the end of a stage, before another card, or nowhere yet. */
interface How { readonly before?: number; readonly holds?: boolean }

const CARD = (number: number): string => `g-board [data-lane] [data-card="${number}"]`;
/** "shop/plan" is the column of the person there, and "shop/plan/PM" that of PM. The last column is *. */
const cellOf = (where: string): string => { const [lane = '', stage, who = ''] = where.split('/'); return `g-board [data-lane="${lane}"] ${stage === undefined ? '' : `[data-stage="${stage}"] `}${who === '*' ? '[data-name="Other"]' : `[data-cell="${who}"]`}`; };

/** What a person sees on the board and does there. */
export class BoardHands {
  private readonly _window: OpenedWindow;

  constructor(window: OpenedWindow) {
    this._window = window;
  }

  public async isOpen(): Promise<boolean> {
    return await this._window.page.locator('g-board').count() === 1;
  }

  /** Who stands where, by the order of the board: "shop/code: 2 3", "shop/code/PM: 4" with somebody else, and "-: 5" for those in no workflow. A closed one has a star. */
  public async cells(): Promise<readonly string[]> {
    return await this._window.page.evaluate(`[...document.querySelectorAll('g-board [data-cell]')].map((cell) => {
      const [lane, stage] = [cell.closest('[data-lane]').dataset.lane, cell.closest('[data-stage]')?.dataset.stage];
      const cards = [...cell.querySelectorAll('g-card')].map((card) => card.dataset.card + (card.classList.contains('closed') ? '*' : ''));
      const who = cell.dataset.cell === '' ? '' : '/' + (cell.dataset.name === 'Other' ? '*' : cell.dataset.cell);
      return cards.length === 0 ? '' : (stage === undefined ? '-' : lane + '/' + stage + who) + ': ' + cards.join(' ');
    }).filter((cell) => cell !== '')`);
  }

  /** The cards of a stage as they lie there, line by line. */
  public async lines(where: string): Promise<readonly (readonly number[])[]> {
    await this.still();
    return await this._window.page.evaluate(`(() => {
      const lines = new Map();
      for (const card of document.querySelectorAll('${cellOf(where)} [data-card]')) { const top = Math.round(card.getBoundingClientRect().top); lines.set(top, [...(lines.get(top) ?? []), Number(card.dataset.card)]); }
      return [...lines.values()];
    })()`);
  }

  /** Until every card has come to where it stands now. */
  public async still(): Promise<void> {
    await this._window.page.evaluate("Promise.all(document.getAnimations().filter((one) => one.effect?.target?.matches?.('g-card')).map((one) => one.finished.catch(() => null))).then(() => null)");
  }

  /** The outlined card, and the one that has the keyboard. */
  public async chosen(): Promise<readonly (string | null)[]> {
    return await this._window.page.evaluate("[document.querySelector('g-card.on')?.dataset.card ?? null, document.activeElement?.closest('g-card')?.dataset.card ?? null]");
  }

  /** With the mouse, as a person carries it. */
  public async carry(number: number, where: string, { before, holds = false }: How = {}): Promise<void> {
    const { page } = this._window;
    const { mouse } = page;
    await page.evaluate(`document.querySelector('${CARD(number)}').scrollIntoView({ block: 'center' })`);
    await this.still();
    const from = await this.box(`${CARD(number)} .title b`);
    await mouse.move(from.x + ON_THE_NAME.x, from.y + ON_THE_NAME.y);
    await mouse.down();
    await mouse.move(from.x + LIFTED.x, from.y + LIFTED.y, { steps: 3 });
    // The rows move when the card has left its own, and a slow computer draws that later. A person goes after them, and lets go where they see that it would go.
    for (let look = 0; look < LOOKS; look += 1) {
      const to = await this.box(before === undefined ? cellOf(where) : CARD(before));
      if (before === undefined) await mouse.move(to.x + to.width - FROM_THE_END.x, to.y + to.height - FROM_THE_END.y, { steps: 6 });
      else await mouse.move(to.x + BEFORE.x, to.y + to.height / 2 + BEFORE.y, { steps: 6 });
      if (await page.locator(`${cellOf(where)}.hot`).count() > 0) break;
    }
    if (!holds) await mouse.up();
  }

  public async box(selector: string): Promise<Box> {
    return await this._window.page.locator(selector).first().boundingBox() ?? { x: 0, y: 0, width: 0, height: 0 };
  }

  public async pressOn(number: number, part = '.title b'): Promise<void> {
    await this._window.page.locator(`${CARD(number)} ${part}`).first().click();
  }

  /** The menu of a card, and one of its lines. */
  public async byMenu(number: number, line: RegExp): Promise<void> {
    await this.pressOn(number, '.move');
    await this._window.page.locator('g-menu button', { hasText: line }).click();
  }
}

/** From now on the page writes down which sizes it wants for the terminals. */
export async function watchSizes({ page }: OpenedWindow): Promise<() => Promise<number>> {
  await page.evaluate(`(() => {
    globalThis.sizes = 0;
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (letter) { if (JSON.parse(letter).kind === 'room') globalThis.sizes += 1; return send.call(this, letter); };
  })()`);
  return async () => await page.evaluate<number>('globalThis.sizes');
}
