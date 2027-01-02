import { EditorSelection, type EditorState, type Extension, type Range, RangeSet, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, GutterMarker, gutter } from '@codemirror/view';
import type { Lying } from '@gripterm/core';
import type { Placed } from './remarks';
import { type Marked, type OnTheScreen, dense, isBlank, spanOf, timesBefore } from './words-in';

/** All remarks are these now. */
export const withRemarks = StateEffect.define<readonly Placed[]>();

/** Where its words stand; or all of its lines, when nobody finds them: a document shows its text without the signs it is made of. */
function wordsOf(doc: Text, { from, to }: Lying, { quote, skips }: Pick<Marked, 'quote' | 'skips'>): readonly [number, number] {
  const begin = doc.line(from).from;
  const text = doc.sliceString(begin, doc.line(to).to);
  const signs = [...Array.from({ length: text.length }).keys()].filter((at) => !isBlank(text.charAt(at)));
  const [first, last] = spanOf(dense(text), { quote, skips })?.map((at) => signs[at]) ?? [];
  return first === undefined || last === undefined ? [begin, begin] : [begin + first, begin + last + 1];
}

/** The number beside the line where it begins. */
class Numbered extends GutterMarker {
  private readonly _placed: Placed;

  constructor(placed: Placed) {
    super();
    this._placed = placed;
  }

  public override eq(other: GutterMarker): boolean {
    return other instanceof Numbered && JSON.stringify(other._placed) === JSON.stringify(this._placed);
  }

  public override toDOM(): Node {
    const { remark: { id, words }, lies, number } = this._placed;
    const sign = document.createElement('span');
    sign.dataset.remark = `${id}`;
    sign.className = lies === null ? 'remark-no changed' : 'remark-no';
    sign.textContent = `${number}`;
    sign.title = lies === null ? `${words}\n\nThis place has changed since` : words;
    return sign;
  }
}

interface Shown {
  readonly lines: DecorationSet;
  readonly numbers: RangeSet<Numbered>;
}

/** The program may have found them in another text than the one that stands here for a moment longer. */
const isIn = (doc: Text, { lies }: Placed): boolean => lies !== null && lies.to <= doc.lines;
function shownIn({ doc }: EditorState, all: readonly Placed[]): Shown {
  const lines = all.filter((one) => isIn(doc, one)).flatMap(({ lies, remark }): readonly Range<Decoration>[] => {
    const [from, to] = lies === null ? [0, 0] : wordsOf(doc, lies, remark);
    return from < to ? [Decoration.mark({ class: 'cm-remark', attributes: { title: remark.words } }).range(from, to)] : [];
  });
  const numbers = all.map((one) => new Numbered(one).range(doc.line(Math.min((one.lies ?? one.remark).from, doc.lines)).from));
  return { lines: Decoration.set(lines, true), numbers: RangeSet.of(numbers, true) };
}

/** These from the beginning: the text would move aside for the first of them. */
const shownFrom = (begins: readonly Placed[]): StateField<Shown> => StateField.define<Shown>({
  create: (state) => shownIn(state, begins),
  update: (before, { effects, state, docChanged, changes }) => {
    const all = effects.findLast((effect) => effect.is(withRemarks))?.value;
    if (all !== undefined) return shownIn(state, all);
    return docChanged ? { lines: before.lines.map(changes), numbers: before.numbers.map(changes) } : before;
  },
  provide: (field) => EditorView.decorations.from(field, ({ lines }) => lines),
});

/** A line below the noted places and a number beside each. `looks` is called with the one somebody presses. */
export function remarked(begins: readonly Placed[], looks: (id: number, beside: DOMRect) => void): Extension {
  const shown = shownFrom(begins);
  return [shown, gutter({
    class: 'cm-remarks', markers: (view) => view.state.field(shown).numbers,
    // Several may stand beside one line.
    domEventHandlers: {
      click: (_view, _line, { target }) => {
        const sign = target instanceof HTMLElement && target.dataset.remark !== undefined ? target : null;
        if (sign !== null) looks(Number(sign.dataset.remark), sign.getBoundingClientRect());
        return sign !== null;
      },
    },
  })];
}

/** Where this ends on the screen. */
function placeOf(view: EditorView, from: number, to: number): Pick<OnTheScreen, 'beside' | 'free'> {
  const [begin, end, text] = [view.coordsAtPos(from), view.coordsAtPos(to, -1), view.contentDOM.getBoundingClientRect()];
  if (end === null) return { beside: text, free: text.right };
  const row = view.coordsAtPos(view.moveToLineBoundary(EditorSelection.cursor(to, -1), true).head, -1);
  // In the last row of it: from where it begins there.
  return { beside: new DOMRect(begin?.top === end.top ? begin.left : text.left, end.top, 0, end.bottom - end.top), free: row?.right ?? end.right };
}

/** What is marked in the editor; null when that is nothing, or when the person writes somewhere else. */
export function markedOn(view: EditorView): OnTheScreen | null {
  const { doc, selection: { main } } = view.state;
  const chosen = doc.sliceString(main.from, main.to);
  const quote = chosen.trim();
  if (quote === '' || !view.hasFocus) return null;
  const at = main.from + chosen.indexOf(quote);
  const [first, last] = [doc.lineAt(at), doc.lineAt(at + quote.length)];
  const [text, before] = [doc.sliceString(first.from, last.to), doc.sliceString(first.from, at)];
  return { marked: { from: first.number, to: last.number, lines: text.split('\n'), quote, skips: timesBefore(dense(text), dense(quote), dense(before).length) }, ...placeOf(view, at, at + quote.length) };
}
