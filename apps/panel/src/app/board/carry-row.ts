import { DOCUMENT, DestroyRef, Injectable, Injector, afterNextRender, inject, signal } from '@angular/core';
import { Hand, type Point } from '../look/hand';

/** So thick is the line, and so far from the rows beside it. */
const LINE = 3;
const APART = 5;

/** One of several that stand one below the other, and what becomes of it. */
interface Row {
  readonly kind: 'lane' | 'stage';
  readonly id: string;
  readonly name: string;
  /** All of them, in their order, as the page has them now. */
  readonly all: () => readonly HTMLElement[];
  /** The id of one of these. */
  readonly idOf: (row: HTMLElement) => string;
  /** It stands before that one from now on, or behind all others. */
  readonly goes: (before: string | null) => void;
}

/** In the hand of the person: what it is, and where the mouse has it. */
interface Ghost extends Pick<Row, 'id' | 'kind' | 'name'> {
  readonly at: Point;
}

/** A line between two rows, in the points of the screen. */
interface Gap {
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

interface Lying {
  readonly id: string;
  readonly box: DOMRect;
}
/** Above this one, or below all of them. They are all as wide. */
function gapAbove(next: Lying | undefined, rows: readonly Lying[]): Gap {
  const { left = 0, width = 0, bottom = 0 } = rows.at(-1)?.box ?? {};
  return { left, width, top: (next === undefined ? bottom + APART : next.box.top - APART) - LINE / 2 };
}
/** Where the one with this id would come to stand: before the first one whose middle is below the mouse. Nothing where it stands already. */
function placeAt(rows: readonly Lying[], id: string, y: number): { readonly before: string | null | undefined; readonly gap: Gap | null } {
  const next = rows.find(({ box }) => y < box.top + box.height / 2);
  const [here, place] = [rows.findIndex((one) => one.id === id), next === undefined ? rows.length : rows.indexOf(next)];
  return place === here || place === here + 1 ? { before: undefined, gap: null } : { before: next?.id ?? null, gap: gapAbove(next, rows) };
}

/** Somebody carries a workflow or a stage up and down among the others. */
@Injectable()
export class CarryRow {
  public readonly ghost = signal<Ghost | null>(null);
  /** Where it would come to stand; null where it stands already. */
  public readonly gap = signal<Gap | null>(null);

  private readonly _document = inject(DOCUMENT);
  private readonly _injector = inject(Injector);
  private readonly _hand = new Hand(this._document);
  /** The id of the one it would stand before. Left out as long as it would stay where it is. */
  private _before: string | null | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.drop(); });
  }

  /** Pressed on one of them. `place` is the part that rolls. */
  public begin(event: PointerEvent, row: Row, place: HTMLElement): void {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    const rolled = place.scrollTop;
    this._hand.take(event, place, {
      lifts: () => { this._before = undefined; },
      moves: (at) => {
        const isNew = this.ghost() === null;
        this.ghost.set({ kind: row.kind, id: row.id, name: row.name, at });
        // The others make themselves small for it, and only then it is known what lies below the mouse.
        if (isNew) afterNextRender(() => { this._look(row); }, { injector: this._injector });
        else this._look(row);
      },
      letsGo: () => {
        const before = this._before;
        this._forget();
        if (before !== undefined) row.goes(before);
        this._comesBack(() => { row.all().find((one) => row.idOf(one) === row.id)?.querySelector('header, .box')?.scrollIntoView({ block: 'nearest' }); });
      },
      drops: () => {
        this._forget();
        this._comesBack(() => { place.scrollTop = rolled; });
      },
    });
  }

  /** It stays where it was. */
  public drop(): void {
    this._hand.drop();
  }

  private _forget(): void {
    this.ghost.set(null);
    this.gap.set(null);
  }

  /** When all of them are as large again as they were. */
  private _comesBack(then: () => void): void {
    afterNextRender(then, { injector: this._injector });
  }

  /** It may have been let go since, before anything was drawn. */
  private _look({ id, all, idOf }: Row): void {
    const ghost = this.ghost();
    if (ghost === null) return;
    const { before, gap } = placeAt(all().map((one) => ({ id: idOf(one), box: one.getBoundingClientRect() })), id, ghost.at.y);
    this._before = before;
    this.gap.set(gap);
  }
}
