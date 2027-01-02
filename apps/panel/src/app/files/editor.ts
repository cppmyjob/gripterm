import { defaultKeymap, history, historyField, historyKeymap, indentWithTab, isolateHistory } from '@codemirror/commands';
import { HighlightStyle, LanguageDescription, bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { unifiedMergeView } from '@codemirror/merge';
import { search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorSelection, EditorState, type Extension, Transaction } from '@codemirror/state';
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { byLines } from './by-lines';
import { type Follower, leading } from './leading';
import type { Lines } from './lines';
import { markedOn, remarked, withRemarks } from './remarks/in-the-editor';
import type { Placed } from './remarks/remarks';
import type { OnTheScreen } from './remarks/words-in';

const LOOK = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent', color: 'var(--ink)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.5' },
  '.cm-content': { userSelect: 'text', caretColor: 'var(--ink)' },
  '.cm-cursor': { borderLeftColor: 'var(--ink)' },
  '.cm-gutters': { backgroundColor: 'var(--base)', color: 'var(--dim)', border: '0' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--here)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--marked) !important' },
  '.cm-searchMatch': { backgroundColor: 'var(--hit)' },
  '.cm-searchMatch-selected': { backgroundColor: 'var(--hit-now)', color: 'var(--base)' },
  // Whatever it is in a program, on that it is read in the colour of the paper.
  '.cm-searchMatch-selected span': { color: 'var(--base)' },
  '.cm-panels': { backgroundColor: 'var(--side)', color: 'var(--ink)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--field)' },
  '.cm-panel.cm-search': { padding: '8px 28px 8px 10px', fontFamily: 'var(--text)' },
  '.cm-panel.cm-search label': { fontSize: '12px' },
  '.cm-panel.cm-search .cm-textfield': { height: '28px', margin: '2px 6px 2px 0', fontSize: '13px' },
  '.cm-panel.cm-search .cm-button': { minHeight: '28px', margin: '2px 6px 2px 0', border: '0', backgroundImage: 'none', backgroundColor: 'var(--field)', fontSize: '12px' },
  '.cm-panel.cm-search [name=close]': { top: '4px', right: '8px', fontSize: '16px' },
  '.cm-changedLine': { backgroundColor: 'var(--come-line) !important' },
  '.cm-changedText': { background: 'var(--come) !important' },
  '.cm-deletedChunk': { backgroundColor: 'var(--gone-line) !important' },
  '.cm-deletedText, .cm-deletedLine del': { background: 'var(--gone) !important', textDecoration: 'none' },
  '.cm-deletedChunk .cm-chunkButtons button': { color: 'var(--ink)' },
  '.cm-changeGutter .cm-changedLineGutter': { backgroundColor: 'var(--plus)' },
  '.cm-changeGutter .cm-deletedLineGutter': { backgroundColor: 'var(--minus)' },
  '.cm-collapsedLines': { background: 'var(--side)', color: 'var(--dim)' },
  '.cm-lead': { textDecoration: 'underline' },
  '.cm-remark': { backgroundColor: 'var(--field)', borderBottom: '2px solid var(--work)' },
  '.cm-remarks .cm-gutterElement': { display: 'flex', gap: '2px', paddingLeft: '4px' },
});

const INKS = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword], color: 'var(--c-word)' },
  { tag: [tags.string, tags.regexp], color: 'var(--c-text)' },
  { tag: [tags.number, tags.bool, tags.atom], color: 'var(--c-number)' },
  { tag: [tags.comment, tags.meta], color: 'var(--c-note)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--c-does)' },
  { tag: [tags.typeName, tags.className, tags.tagName], color: 'var(--c-kind)' },
  { tag: [tags.attributeName, tags.propertyName], color: 'var(--c-field)' },
  { tag: tags.heading, fontWeight: '600' },
  { tag: tags.link, textDecoration: 'underline' },
]);

/** Files that hold a language the editor knows under another ending. */
const ALSO: readonly (readonly [RegExp, string])[] = [
  [/\.(?:\w+proj|props|targets|config|resx|xaml|nuspec|manifest)$/iu, 'XML'],
  [/\.(?:aspx|ascx|cshtml|razor|vue|svelte)$/iu, 'HTML'],
  [/\.(?:jsonc|jsonl)$/iu, 'JSON'],
  [/^\.(?:env|editorconfig|gitconfig|npmrc)/iu, 'Properties files'],
];
/** Colours cost time for every sign, and nobody reads the colours of a file that long. */
const LONGEST_IN_COLOUR = 2_000_000;
const TAB_SIZE = 4;
/** So many files are remembered with their cursor and what can be undone in them. */
const MOST_REMEMBERED = 20;
const KEPT = { history: historyField };

export function languageOf(name: string): LanguageDescription | null {
  const known = ALSO.find(([pattern]) => pattern.test(name))?.[1];
  return known === undefined ? LanguageDescription.matchFilename(languages, name) : LanguageDescription.matchLanguageName(languages, known);
}

/** How the first line that is indented does it, so that a new one does the same. */
export function indentOf(text: string): string {
  const [, indent = '  '] = /^(\t| {2,8})(?=\S)/mu.exec(text) ?? [];
  return indent;
}

/** One place of the text goes back to what it was. There is no button for the opposite: what stays needs none. */
function putBack(type: 'accept' | 'reject', action: (event: MouseEvent) => void): HTMLElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'quiet';
  button.textContent = 'Put back';
  button.hidden = type === 'accept';
  button.addEventListener('mousedown', action);
  return button;
}

/** Nothing changes the text, whatever is pressed. "Put back" would do it otherwise. */
const lock = (locked: boolean): Extension => (locked ? [EditorState.readOnly.of(true), EditorState.changeFilter.of(() => false)] : []);

/** Where nothing can be changed nothing can be put back. */
const comparison = (other: string | null, locked: boolean): Extension => (other === null ? [] : unifiedMergeView({
  original: other, mergeControls: locked ? false : putBack, diffConfig: { override: (before, now) => byLines(before, now) }, collapseUnchanged: { margin: 3, minSize: 8 },
}));

export interface EditorOptions {
  readonly place: HTMLElement;
  /** Tells files apart. Its last part says in which language it is. */
  readonly path: string;
  readonly name: string;
  readonly text: string;
  /** Shows what differs from this text, and lets it be put back. */
  readonly against: string | null;
  readonly locked: boolean;
  /** The person has written it, and nobody has saved it yet. */
  readonly isOwn: boolean;
  /** The first line in sight. */
  readonly top: number;
  /** Goes where a path in the text leads. */
  readonly follower: Follower;
  readonly written: (text: string) => void;
  readonly moved: (top: number) => void;
  /** What the person has noted in it. */
  readonly remarks: readonly Placed[];
  /** They want to see one of these. */
  readonly looked: (id: number, beside: DOMRect) => void;
  /** The paper is light. What the library draws by itself is of another colour then. */
  readonly isLight: boolean;
}

/** Where a text is written: the library, told how to behave in this window. It is large, so it is fetched when the first file is opened. */
export class Editor {
  /** Whoever comes back to a file goes on where they were, and can take back what they have written. */
  private static readonly _LEFT = new Map<string, unknown>();

  private readonly _view: EditorView;
  private readonly _path: string;
  private readonly _against = new Compartment();
  private readonly _lock = new Compartment();
  private readonly _paper = new Compartment();
  private _other: string | null;
  private _locked: boolean;
  /** It is given a text and does not write it. */
  private _given = false;
  private _isOwn: boolean;
  private _over = false;

  constructor({ place, path, name, text, against, locked, isOwn, top, follower, written, moved, remarks, looked, isLight }: EditorOptions) {
    const language = new Compartment();
    this._path = path;
    this._other = against;
    this._locked = locked;
    this._isOwn = isOwn;
    const extensions = [
      remarked(remarks, looked), lineNumbers(), highlightActiveLineGutter(), history(), drawSelection(), indentOnInput(), bracketMatching(), highlightActiveLine(), search({ top: true }), EditorView.lineWrapping, leading(follower),
      this._lock.of(lock(locked)), this._paper.of(EditorView.darkTheme.of(!isLight)), EditorState.tabSize.of(TAB_SIZE), indentUnit.of(indentOf(text)), LOOK, syntaxHighlighting(INKS), language.of([]), this._against.of(comparison(against, locked)),
      EditorView.contentAttributes.of({ 'aria-label': name, spellcheck: 'false' }),
      // It would go back a piece of the text for this key. Beside a file it leads back to the file before, and that is not the editor's to do.
      keymap.of([{ key: 'Alt-ArrowLeft', run: () => true }, ...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
      EditorView.updateListener.of(({ docChanged, state }) => { if (docChanged && !this._given) written(state.doc.toString()); }),
    ];
    this._view = new EditorView({ parent: place, state: this._begin(text, extensions) });
    if (top > 1) this._show(top, 'start');
    this._view.scrollDOM.addEventListener('scroll', () => { moved(this._top()); }, { passive: true });
    const known = text.length > LONGEST_IN_COLOUR ? null : languageOf(name);
    void known?.load().then((support) => { if (!this._over) this._view.dispatch({ effects: language.reconfigure(support) }); });
  }

  /**
   * The text is another one now. Only what differs is replaced, so the person stays where they
   * are. What somebody else has written they cannot take back: it was not theirs. But when
   * they give up what they have written themselves, that can be had again.
   */
  public become({ text, against, locked, isOwn }: Pick<EditorOptions, 'against' | 'isOwn' | 'locked' | 'text'>): void {
    const now = this._view.state.doc.toString();
    if (now !== text) {
      const shorter = Math.min(now.length, text.length);
      let above = 0;
      while (above < shorter && now[above] === text[above]) above += 1;
      let below = 0;
      while (below < shorter - above && now.at(-1 - below) === text.at(-1 - below)) below += 1;
      this._given = true;
      this._view.dispatch({ changes: { from: above, to: now.length - below, insert: text.slice(above, text.length - below) }, annotations: [Transaction.addToHistory.of(this._isOwn), isolateHistory.of('full')], filter: false });
      this._given = false;
    }
    if (against !== this._other || locked !== this._locked) this._view.dispatch({ effects: this._against.reconfigure(comparison(against, locked)) });
    if (locked !== this._locked) this._view.dispatch({ effects: this._lock.reconfigure(lock(locked)) });
    [this._other, this._locked, this._isOwn] = [against, locked, isOwn];
  }

  /** Goes to a line somebody has named. Who has the keyboard is not for the editor to say. */
  public goTo(line: number): void {
    this._show(line, 'center');
    this._view.dispatch({ selection: EditorSelection.cursor(this._lineAt(line)) });
  }

  /** From now on these are noted in it. */
  public note(all: readonly Placed[]): void {
    this._view.dispatch({ effects: withRemarks.of(all) });
  }

  /** The window has another paper from now on. */
  public dress(isLight: boolean): void {
    this._view.dispatch({ effects: this._paper.reconfigure(EditorView.darkTheme.of(!isLight)) });
  }

  /** What they have marked, for a word about it. */
  public marked(): OnTheScreen | null {
    return markedOn(this._view);
  }

  /** The keyboard stands behind it then. */
  public unmark(): void {
    this._view.dispatch({ selection: EditorSelection.cursor(this._view.state.selection.main.to) });
  }

  /** The first and the last line the person is in; null when they write somewhere else. */
  public lines(): Lines | null {
    const { hasFocus, state: { doc, selection: { main } } } = this._view;
    // Whoever marks whole lines ends at the beginning of the next one.
    return hasFocus ? [doc.lineAt(main.from).number, doc.lineAt(Math.max(main.from, main.to - 1)).number] : null;
  }

  public dispose(): void {
    this._over = true;
    Editor._LEFT.delete(this._path);
    Editor._LEFT.set(this._path, this._view.state.toJSON(KEPT));
    for (const oldest of [...Editor._LEFT.keys()].slice(0, Math.max(0, Editor._LEFT.size - MOST_REMEMBERED))) Editor._LEFT.delete(oldest);
    this._view.destroy();
  }

  private _begin(text: string, extensions: Extension): EditorState {
    const left = Editor._LEFT.get(this._path);
    const again = left === undefined ? null : EditorState.fromJSON(left, { extensions }, KEPT);
    // Somebody may have written into the file meanwhile, and then nobody knows what there is to undo.
    return again?.doc.toString() === text ? again : EditorState.create({ doc: text, extensions });
  }

  private _lineAt(line: number): number {
    const { doc } = this._view.state;
    return doc.line(Math.max(1, Math.min(line, doc.lines))).from;
  }

  private _show(line: number, where: 'center' | 'start'): void {
    this._view.dispatch({ effects: EditorView.scrollIntoView(this._lineAt(line), { y: where }) });
  }

  private _top(): number {
    const { doc } = this._view.state;
    return doc.lineAt(this._view.lineBlockAtHeight(this._view.scrollDOM.scrollTop).from).number;
  }
}
