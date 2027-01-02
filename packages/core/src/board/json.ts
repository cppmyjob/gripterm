/** Something a text says, and the line where it begins. The first line is 1. */
export interface Located {
  readonly value: unknown;
  readonly line: number;
  /** What is in it, by the names of the fields or by the places in a list. */
  readonly inside: ReadonlyMap<string, Located>;
}

/** Why somebody cannot read a text, for the person who has written it, and in which line. Null when no line is to blame. */
export interface Wrong {
  readonly why: string;
  readonly line: number | null;
}

/** Whoever goes deeper than that has written no list of stages. */
const DEEPEST = 50;
const SPACE = /[ \t\r\n]*/uy;
/** And what people write between, where that is allowed. */
const SPACE_AND_WORDS = /(?:[ \t\r\n]|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/uy;
const WORDS = /"(?:[^"\\\n]|\\.)*"/uy;
const PLAIN = /true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/uy;
const NOTHING: ReadonlyMap<string, Located> = new Map();

/** Something in a text that cannot stay as somebody has written it. */
export class Unfit extends Error {
  public readonly wrong: Wrong;

  constructor(wrong: Wrong) {
    super(wrong.why);
    this.wrong = wrong;
  }
}
/** Whatever goes wrong while a text is read costs that text and nothing else, also when it is a mistake of this program. */
export const wrongOf = (error: unknown): Wrong => (error instanceof Unfit ? error.wrong : { why: String(error), line: null });

/** Comments may stand in it, and a comma before a bracket and behind the last one: so it is written in the settings of some programs, and so somebody copies it. */
interface How { readonly isLenient?: boolean }

/** Reads JSON as strictly as everybody does, or as they write it in the settings of some programs. It knows where everything stands, and so it can always say where a mistake is. */
class Reader {
  private readonly _text: string;
  private readonly _isLenient: boolean;
  private _at = 0;
  private _counted = { at: 0, line: 1 };

  constructor(text: string, { isLenient = false }: How) {
    this._text = text;
    this._isLenient = isLenient;
  }

  public read(): Located {
    const all = this._value(0);
    if (this._isLenient) this._is(',');
    this._skip();
    if (this._at < this._text.length) throw this._stray('Something stands behind the last bracket.');
    return all;
  }

  private _broken(why: string, at = this._at): Unfit {
    return new Unfit({ why, line: this._lineOf(at) });
  }

  /** People and agents like to write comments. Everybody else would refuse the file, so it is said. */
  private _stray(why: string): Unfit {
    return this._broken(this._text[this._at] === '/' ? 'A comment cannot stand in this file.' : why);
  }

  /** That is asked from the top to the bottom, so it goes on where it was asked the last time. */
  private _lineOf(at: number): number {
    const from = at < this._counted.at ? { at: 0, line: 1 } : this._counted;
    this._counted = { at, line: from.line + this._text.slice(from.at, at).split('\n').length - 1 };
    return this._counted.line;
  }

  private _take(what: RegExp): string | null {
    const from = new RegExp(what.source, what.flags);
    from.lastIndex = this._at;
    const found = from.exec(this._text)?.[0] ?? null;
    if (found !== null) this._at += found.length;
    return found;
  }

  private _skip(): void {
    this._take(this._isLenient ? SPACE_AND_WORDS : SPACE);
  }

  /** The next sign, or nothing. When it is this one it is behind us now. */
  private _is(sign: string): boolean {
    this._skip();
    if (this._text[this._at] !== sign) return false;
    this._at += 1;
    return true;
  }

  private _value(depth: number): Located {
    this._skip();
    if (depth > DEEPEST) throw this._broken('It goes too deep.');
    const line = this._lineOf(this._at);
    if (this._is('{')) return { line, ...this._fields(depth) };
    if (this._is('[')) return { line, ...this._list(depth) };
    return { line, value: this._text[this._at] === '"' ? this._words() : this._plain(), inside: NOTHING };
  }

  private _words(): string {
    const from = this._at;
    const found = this._take(WORDS);
    if (found === null) throw this._broken('A quotation mark is missing at the end of these words.');
    try {
      return JSON.parse(found) as string;
    } catch {
      throw this._broken('These words have a sign that cannot stand in them.', from);
    }
  }

  private _plain(): unknown {
    const found = this._take(PLAIN);
    if (found !== null) return JSON.parse(found);
    if (this._at === this._text.length) throw this._ends();
    throw this._stray('Words have to stand in quotation marks, and something else than words is a number, true or false.');
  }

  /** Where the text breaks off somebody was not done with it. That is told of its last line with something in it. */
  private _ends(): Unfit {
    return this._broken('It breaks off here: a bracket is still open.', this._text.trimEnd().length);
  }

  /** What stands between two brackets, one by one. After a comma there has to be another one. */
  private _all(end: string, one: () => void): void {
    if (this._is(end)) return;
    do {
      const comma = this._at - 1;
      if (this._is(end)) {
        if (this._isLenient) return;
        throw this._broken('There is a comma too many before the bracket.', comma);
      }
      one();
    } while (this._is(','));
    if (this._is(end)) return;
    if (this._at === this._text.length) throw this._ends();
    throw this._stray('A comma is missing before this, or a bracket is.');
  }

  private _list(depth: number): Pick<Located, 'inside' | 'value'> {
    const all: Located[] = [];
    this._all(']', () => { all.push(this._value(depth + 1)); });
    return { value: all.map(({ value }) => value), inside: new Map(all.map((one, place) => [`${place}`, one])) };
  }

  private _fields(depth: number): Pick<Located, 'inside' | 'value'> {
    const inside = new Map<string, Located>();
    this._all('}', () => {
      if (this._text[this._at] !== '"') throw this._at === this._text.length ? this._ends() : this._stray('The name of a field has to stand in quotation marks.');
      const from = this._at;
      const name = this._words();
      // Only one of the two would be there the next time the file is written.
      if (inside.has(name)) throw this._broken(`"${name}" is there twice.`, from);
      if (!this._is(':')) throw this._at === this._text.length ? this._ends() : this._stray('A colon is missing after the name of the field.');
      inside.set(name, this._value(depth + 1));
    });
    return { value: Object.fromEntries([...inside].map(([name, { value }]) => [name, value])), inside };
  }
}

/** The sign Windows likes to put at the beginning of a file. It is no mistake. */
const MARK = /^\uFEFF/u;

export function readJson(text: string, how: How = {}): Located | { readonly wrong: Wrong } {
  try {
    return new Reader(text.replace(MARK, ''), how).read();
  } catch (error) {
    return { wrong: wrongOf(error) };
  }
}
