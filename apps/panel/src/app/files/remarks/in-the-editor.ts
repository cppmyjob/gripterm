import { type EditorState, type Extension, type Range, RangeSet, StateEffect, StateField, type Text } from '@codemirror/state';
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

/** What is marked in the editor; null when that is nothing, or when the person writes somewhere else. */
export function markedOn(view: EditorView): OnTheScreen | null {
  const { doc, selection: { main } } = view.state;
  const chosen = doc.sliceString(main.from, main.to);
  const quote = chosen.trim();
  if (quote === '' || !view.hasFocus) return null;
  const at = main.from + chosen.indexOf(quote);
  const [first, last] = [doc.lineAt(at), doc.lineAt(at + quote.length)];
  const [begin, end, box] = [view.coordsAtPos(at), view.coordsAtPos(at + quote.length, -1), view.contentDOM.getBoundingClientRect()];
  // Below the last row of it: from where it begins there.
  const beside = end === null ? box : new DOMRect(begin?.top === end.top ? begin.left : box.left, end.top, 0, end.bottom - end.top);
  const [text, before] = [doc.sliceString(first.from, last.to), doc.sliceString(first.from, at)].map(dense);
  return { marked: { from: first.number, to: last.number, lines: doc.sliceString(first.from, last.to).split('\n'), quote, skips: timesBefore(text ?? '', dense(quote), before?.length ?? 0) }, beside };
}
