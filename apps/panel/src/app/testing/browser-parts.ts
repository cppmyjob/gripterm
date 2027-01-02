type Changed = () => void;

const watchers = new Set<Changed>();
const WIDTH_OF_A_SAMPLE = 256;
const HEIGHT_OF_A_LINE = 16;

class PretendResizeObserver {
  private readonly _changed: Changed;

  constructor(changed: Changed) {
    this._changed = changed;
  }

  public observe(): void {
    watchers.add(this._changed);
  }

  public disconnect(): void {
    watchers.delete(this._changed);
  }
}

/** What the browser draws over a text under one name. Nobody sees it there, and a test can ask for it. */
class PretendHighlight extends Set<Range> {
  constructor(...ranges: readonly Range[]) {
    super(ranges);
  }
}

const nothing = (): undefined => undefined;

/** Adds the parts of a browser that the one for tests does not have. */
export function addBrowserParts(): void {
  Object.assign(globalThis, {
    ResizeObserver: PretendResizeObserver,
    Highlight: PretendHighlight,
    CSS: { ...globalThis.CSS, highlights: new Map() },
    matchMedia: () => ({ matches: false, addEventListener: nothing, removeEventListener: nothing, addListener: nothing, removeListener: nothing }),
  });
  // Nothing has a size there, and a terminal whose letters have none cannot be scrolled.
  Object.defineProperties(HTMLElement.prototype, { offsetWidth: { configurable: true, get: () => WIDTH_OF_A_SAMPLE }, offsetHeight: { configurable: true, get: () => HEIGHT_OF_A_LINE } });
  // An editor measures its text. Nobody sees it there, and it has no place.
  Object.assign(Range.prototype, { getClientRects: () => [], getBoundingClientRect: () => document.body.getBoundingClientRect() });
  Object.assign(HTMLElement.prototype, { animate: nothing, getAnimations: () => [], scrollIntoView: nothing, setPointerCapture: nothing });
  // The terminal draws without it, and the browser for tests complains every time it is asked for one.
  Object.assign(HTMLCanvasElement.prototype, { getContext: () => null });
}

/** The window has another size now. */
export function resizeWindow(): void {
  for (const changed of watchers) changed();
}
