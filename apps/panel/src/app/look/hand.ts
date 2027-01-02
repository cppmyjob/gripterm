/** A hand is never quite still. What moves less than this is a press. */
const HOLDS = 6;
/** Near its edge the place where it is carried rolls on, so many points with every picture. */
const NEAR = 46;
const ROLLS = 9;

/** Where the mouse is, or how far it has gone. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** What becomes of something that somebody has in the hand. */
interface Carried {
  /** The mouse has gone away with it, so it is no press. */
  readonly lifts: () => void;
  /** It is there now, and has come so far; also when only the place below it has rolled on. */
  readonly moves: (at: Point, way: Point) => void;
  /** It is let go where it was seen the last. */
  readonly letsGo: () => void;
  /** It stays where it was. */
  readonly drops: () => void;
}

/** The mouse of a person who carries something over the page. They have one thing in the hand at a time, and Escape leaves it where it was. */
export class Hand {
  private readonly _document: Document;
  private _carried: Carried | null = null;
  private _gone = new AbortController();
  private _isLifted = false;
  private _at: Point = { x: 0, y: 0 };
  private _way: Point = { x: 0, y: 0 };

  constructor(document: Document) {
    this._document = document;
  }

  /** From the press on. `place` is the part that rolls. */
  public take({ clientX: x, clientY: y }: PointerEvent, place: HTMLElement, carried: Carried): void {
    this.drop();
    this._carried = carried;
    this._gone = new AbortController();
    const [window, { signal }] = [this._document.defaultView, this._gone];
    window?.addEventListener('pointermove', ({ clientX, clientY }) => {
      [this._at, this._way] = [{ x: clientX, y: clientY }, { x: clientX - x, y: clientY - y }];
      if (!this._isLifted && Math.hypot(this._way.x, this._way.y) < HOLDS) return;
      if (!this._isLifted) this._lift(carried, place, signal);
      carried.moves(this._at, this._way);
    }, { signal });
    window?.addEventListener('pointerup', () => { if (this._opens()) carried.letsGo(); }, { signal });
    window?.addEventListener('pointercancel', () => { this.drop(); }, { signal });
    window?.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !this._isLifted) return;
      event.preventDefault();
      event.stopPropagation();
      this.drop();
    }, { capture: true, signal });
  }

  public drop(): void {
    const carried = this._carried;
    if (this._opens()) carried?.drops();
  }

  /** There is nothing in it any more. Tells whether there was: a press is nothing. */
  private _opens(): boolean {
    const wasLifted = this._isLifted;
    this._gone.abort();
    [this._carried, this._isLifted] = [null, false];
    return wasLifted;
  }

  private _lift(carried: Carried, place: HTMLElement, signal: AbortSignal): void {
    this._isLifted = true;
    carried.lifts();
    this._roll(carried, place, signal);
  }

  /** Also while the mouse rests there. */
  private _roll(carried: Carried, place: HTMLElement, gone: AbortSignal): void {
    const { top, bottom } = place.getBoundingClientRect();
    const before = place.scrollTop;
    if (this._at.y > bottom - NEAR) place.scrollTop += ROLLS;
    else if (this._at.y < top + NEAR) place.scrollTop -= ROLLS;
    if (place.scrollTop !== before) carried.moves(this._at, this._way);
    this._document.defaultView?.requestAnimationFrame(() => { if (!gone.aborted) this._roll(carried, place, gone); });
  }
}
