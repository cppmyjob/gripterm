import type { EditorView } from '@codemirror/view';

type Spot = Readonly<Record<'x' | 'y', number>>;

/** The pretend browser lays nothing out, so in these tests every sign of an editor is ten pixels wide and ten high. */
const SIGN = 10;

/** As the editor tells the place that is nearest to a point. */
export function nearest(this: EditorView, { x, y }: Spot): number {
  const line = this.state.doc.line(Math.min(this.state.doc.lines, Math.floor(y / SIGN) + 1));
  return line.from + Math.min(line.length, Math.round(x / SIGN));
}

/** As it tells where the sign after a place is. */
export function around(this: EditorView, place: number): Pick<DOMRect, 'bottom' | 'left' | 'right' | 'top'> | null {
  const { from, to, number } = this.state.doc.lineAt(place);
  const [left, top] = [(place - from) * SIGN, (number - 1) * SIGN];
  return place === to ? null : { left, right: left + SIGN, top, bottom: top + SIGN };
}

/** What a mouse does at a sign of a line, both counted from nothing. Tells whether somebody has taken it. */
export function mouse(place: Element, kind: string, [line, sign]: readonly [number, number], held: MouseEventInit = {}): boolean {
  return !place.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, clientX: sign * SIGN + SIGN / 2, clientY: line * SIGN + SIGN / 2, ...held }));
}
