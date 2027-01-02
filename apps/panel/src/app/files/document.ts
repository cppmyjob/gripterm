import { mentionsIn, placeIn } from '@gripterm/core';
import MarkdownIt, { type Token } from 'markdown-it';

/** What a person can do in a document. */
export interface Acts {
  readonly tick: (line: number, on: boolean) => void;
  /** A file, by its path as the document writes it. */
  readonly open: (path: string, line: number | null, event: MouseEvent) => void;
  /** A page of the web. */
  readonly visit: (address: string) => void;
}

/** Nothing else becomes an element, whatever the text says. */
const ELEMENTS: ReadonlySet<string> = new Set(['blockquote', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'ol', 'p', 's', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul']);
const BOX = /^\[([ x])\]\s+/iu;
const WEB = /^https?:\/\//iu;
/** Some documents begin with a few lines for a program. */
const FOR_A_PROGRAM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u;

const markdown = new MarkdownIt({ html: false, linkify: true });
// Without it "plan.md" is a page of the web: there is a country whose addresses end like that.
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
// Where a link may lead is decided below, for every address in the same way.
markdown.validateLink = (): boolean => true;

const element = <Name extends keyof HTMLElementTagNameMap>(name: Name, words = ''): HTMLElementTagNameMap[Name] => {
  const made = document.createElement(name);
  made.textContent = words;
  return made;
};

/** As it is written in an address that leads to a heading. */
const nameOf = (heading: string): string => heading.trim().toLowerCase().replaceAll(/[^\p{L}\p{N}\s_-]/gu, '').replaceAll(/\s/gu, '-');

function goToHeading(from: HTMLElement, name: string): void {
  const headings = [...from.closest('[data-line]')?.parentElement?.querySelectorAll('h1, h2, h3, h4, h5, h6') ?? []];
  headings.find((heading) => nameOf(heading.textContent) === name)?.scrollIntoView();
}

function decoded(address: string): string {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

/** The element that leads to this address, or null when nobody should go there. */
function linkTo(address: string, { open, visit }: Acts): HTMLElement | null {
  const button = element('button');
  button.type = 'button';
  button.className = 'link';
  button.title = decoded(address);
  const act = (what: (event: MouseEvent) => void): HTMLElement => { button.addEventListener('click', what); return button; };
  if (WEB.test(address)) return act(() => { visit(address); });
  if (address.startsWith('#')) return act(() => { goToHeading(button, decoded(address.slice(1))); });
  const place = placeIn(address);
  return place === null ? null : act((event) => { open(place.path, place.line, event); });
}

/** Code that is written like a path may be one. Whoever shows the document finds out. */
function code(words: string): HTMLElement {
  const made = element('code', words);
  const [mention] = mentionsIn(words);
  if (mention?.from !== 0 || mention.to !== words.length) return made;
  made.dataset.path = mention.path;
  if (mention.line !== null) made.dataset.at = String(mention.line);
  return made;
}

/** Its words stand there until somebody has found the picture. From the web none is fetched. */
function picture(token: Token): HTMLElement {
  const made = element('em', `[${token.content || 'a picture'}]`);
  const address = String(token.attrGet('src') ?? '');
  made.title = decoded(address);
  if (placeIn(address) !== null) made.dataset.picture = address;
  return made;
}

function block({ content, map }: Token): HTMLElement {
  const made = element('pre');
  made.append(element('code', content));
  if (map !== null) made.dataset.line = String(map[0]);
  return made;
}

/** An element as the text wants it, and in no other way. */
function dressed(made: HTMLElement, token: Token): HTMLElement {
  if (token.map !== null) made.dataset.line = String(token.map[0]);
  const start = token.attrGet('start');
  if (made instanceof HTMLOListElement && start !== null) made.start = Number(start);
  const align = /^text-align:(left|center|right)$/u.exec(String(token.attrGet('style') ?? ''))?.[1];
  if (align !== undefined) made.style.textAlign = align;
  return made;
}

/** Puts the document together, one piece of the parsed text after the other. */
class Drawing {
  public readonly roots: Node[] = [];
  private readonly _acts: Acts;
  /** Those that are still open. Null stands for one that is left out: what is in it goes to the one around. */
  private readonly _open: (HTMLElement | null)[] = [];
  /** The line of the list item that has just begun. A box belongs at its beginning and nowhere else. */
  private _itemLine: number | null = null;

  constructor(acts: Acts) {
    this._acts = acts;
  }

  public draw(tokens: readonly Token[]): void {
    for (const token of tokens) {
      if (token.nesting === 1) this._begin(token);
      else if (token.nesting === -1) this._open.pop();
      else this._whole(token);
    }
  }

  private _add(node: Node): void {
    const around = this._open.findLast((one) => one !== null);
    if (around) around.append(node);
    else this.roots.push(node);
  }

  private _begin(token: Token): void {
    const made = this._elementOf(token);
    if (made !== null) this._add(dressed(made, token));
    if (token.type === 'list_item_open') this._itemLine = token.map?.[0] ?? null;
    this._open.push(made);
  }

  private _elementOf(token: Token): HTMLElement | null {
    if (token.type === 'link_open') return linkTo(String(token.attrGet('href') ?? ''), this._acts);
    return ELEMENTS.has(token.tag) && !token.hidden ? document.createElement(token.tag) : null;
  }

  private _whole(token: Token): void {
    if (token.type === 'inline') { this._line(token); return; }
    const made = PIECES[token.type]?.(token);
    if (made !== undefined) this._add(made);
  }

  private _line(token: Token): void {
    const line = this._itemLine;
    this._itemLine = null;
    const pieces = token.children ?? [];
    const box = line === null ? null : BOX.exec(pieces[0]?.type === 'text' ? pieces[0].content : '');
    if (box === null || line === null) { this.draw(pieces); return; }
    this._open.findLast((one) => one !== null)?.classList.add('box');
    const words = this._box(line, box[1] !== ' ');
    this._open.push(words);
    if (pieces[0] !== undefined) this._add(document.createTextNode(pieces[0].content.slice(box[0].length)));
    this.draw(pieces.slice(1));
    this._open.pop();
  }

  /** It shows what is in the file. A press asks for the other thing, and the box changes when the file has. */
  private _box(line: number, checked: boolean): HTMLElement {
    const [label, input, words] = [element('label'), element('input'), element('span')];
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('click', (event) => {
      event.preventDefault();
      this._acts.tick(line, !checked);
    });
    label.append(input, words);
    this._add(label);
    return words;
  }
}

/** Pieces that are whole by themselves, by the name the library gives them. */
const PIECES: Readonly<Record<string, (token: Token) => Node>> = {
  text: ({ content }) => document.createTextNode(content),
  code_inline: ({ content }) => code(content),
  softbreak: () => document.createTextNode('\n'),
  hardbreak: () => element('br'),
  hr: (token) => dressed(element('hr'), token),
  image: (token) => picture(token),
  fence: (token) => block(token),
  code_block: (token) => block(token),
};

/** The elements of a document. They are made one by one, so nothing in the text can become anything else. */
export function drawDocument(text: string, acts: Acts): readonly Node[] {
  const [whole = '', forAProgram] = FOR_A_PROGRAM.exec(text) ?? [];
  const drawing = new Drawing(acts);
  // As many lines as before, so that each of them is still where it was.
  drawing.draw(markdown.parse(`${whole.replaceAll(/[^\n]/gu, '')}${text.slice(whole.length)}`, {}));
  return forAProgram === undefined ? drawing.roots : [element('pre', forAProgram), ...drawing.roots];
}
