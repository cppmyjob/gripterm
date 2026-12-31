import type { Extension } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, type PluginValue, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { mentionsIn } from '@gripterm/core';
import { isMain } from '../look/this-system';

/** Words in a text that are the path of a file. */
export interface Lead {
  readonly words: string;
  readonly line: number | null;
  /** There may be several of that name. */
  readonly files: readonly string[];
}

export interface Follower {
  /** Tells whether the person is still at the file they were at. */
  readonly visit: () => number | null;
  /** Which files are meant by these words, for each of them. */
  readonly find: (words: readonly string[]) => Promise<readonly (readonly string[])[]>;
  /** What the mouse is over now, or null when that leads nowhere. */
  readonly over: (lead: Lead | null) => void;
  readonly pressed: (lead: Lead, at: { readonly x: number; readonly y: number }) => void;
}

/** Where words stand that may be a path, in all the lengths they may have. */
interface Place {
  /** Where the line begins. */
  readonly from: number;
  readonly mentions: ReturnType<typeof mentionsIn>;
}
const keyOf = (place: Place | null): string => (place === null ? '' : [place.from, ...place.mentions.map(({ from, to }) => `${from}-${to}`)].join(' '));

/** Nobody has written a longer line by hand, and it would be read anew with every step of the mouse. */
const LONGEST_LINE = 2000;
const LEFT = 0;
const UNDERLINED = Decoration.mark({ class: 'cm-lead' });

/** The sign under the mouse. The editor tells the nearest one to a point, also when that is far beside the text. */
function signUnder(view: EditorView, { clientX: x, clientY: y }: MouseEvent): number | null {
  const near = view.posAtCoords({ x, y });
  const isUnder = (sign: number): boolean => {
    const place = sign < 0 ? null : view.coordsForChar(sign);
    return place !== null && place.left <= x && x <= place.right && place.top <= y && y <= place.bottom;
  };
  return near === null ? null : [near, near - 1].find(isUnder) ?? null;
}

/** The mouse in a text that is written. With Ctrl a click on a path goes there, as in the terminal. */
class Leading implements PluginValue {
  public decorations: DecorationSet = Decoration.none;
  private readonly _view: EditorView;
  private readonly _follower: Follower;
  /** What the mouse is over. */
  private _place: Place | null = null;
  private _lead: Lead | null = null;

  constructor(view: EditorView, follower: Follower) {
    this._view = view;
    this._follower = follower;
  }

  public update({ docChanged }: ViewUpdate): void {
    if (!docChanged) return;
    this.decorations = Decoration.none;
    this._forget();
  }

  public destroy(): void {
    this._forget();
  }

  public async move(event: MouseEvent): Promise<void> {
    const place = this._placeUnder(event);
    if (keyOf(place) === keyOf(this._place)) return;
    this.leave();
    this._place = place;
    const found = place === null ? null : await this._leadAt(place);
    // The mouse may be somewhere else by now, or the text another one.
    if (found === null || this._place !== place) return;
    const { lead, from, to } = found;
    this._lead = lead;
    this._follower.over(lead);
    this._underline(Decoration.set([UNDERLINED.range(from, to)]));
  }

  public leave(): void {
    if (this._lead !== null) this._underline(Decoration.none);
    this._forget();
  }

  /** Whether that press is for a path. The cursor stays where it is then. */
  public press(event: MouseEvent): boolean {
    const place = isMain(event) && event.button === LEFT ? this._placeUnder(event) : null;
    if (place !== null && event.type === 'click') void this._follow(place, { x: event.clientX, y: event.clientY });
    return place !== null;
  }

  private async _follow(place: Place, at: { readonly x: number; readonly y: number }): Promise<void> {
    const visit = this._follower.visit();
    const found = await this._leadAt(place);
    if (found !== null && this._follower.visit() === visit) this._follower.pressed(found.lead, at);
  }

  private _placeUnder(event: MouseEvent): Place | null {
    const sign = signUnder(this._view, event);
    const line = sign === null ? null : this._view.state.doc.lineAt(sign);
    if (sign === null || line === null || line.length > LONGEST_LINE) return null;
    const mentions = mentionsIn(line.text).filter(({ from, to }) => line.from + from <= sign && sign < line.from + to);
    return mentions.length === 0 ? null : { from: line.from, mentions };
  }

  /** The longest one that is on the disk is the one that was meant. */
  private async _leadAt({ from: start, mentions }: Place): Promise<{ readonly lead: Lead; readonly from: number; readonly to: number } | null> {
    const files = await this._follower.find(mentions.map(({ path }) => path));
    const at = files.findIndex((found) => found.length > 0);
    const mention = mentions[at];
    if (mention === undefined) return null;
    return { lead: { words: mention.path, line: mention.line, files: files[at] ?? [] }, from: start + mention.from, to: start + mention.to };
  }

  private _underline(decorations: DecorationSet): void {
    this.decorations = decorations;
    // The view looks at them only after something has happened in it.
    this._view.dispatch({});
  }

  private _forget(): void {
    if (this._lead !== null) this._follower.over(null);
    [this._place, this._lead] = [null, null];
  }
}

export const leading = (follower: Follower): Extension => ViewPlugin.define((view) => new Leading(view, follower), {
  decorations: ({ decorations }) => decorations,
  eventHandlers: {
    mousemove(event) { void this.move(event); },
    mouseleave() { this.leave(); },
    mousedown(event) { return this.press(event); },
    click(event) { return this.press(event); },
  },
});
