import { type Located, Unfit, type Wrong, readJson, wrongOf } from '../board/json';
import { LONGEST_NAME } from '../board/workflow';
import { type Colour, inFull, isColour, isSolid } from './colour';
import { TERMINAL_NAMES, type TerminalName, WINDOW_NAMES, type WindowName, isThin } from './names';

/** How the window looks, as somebody has written it: a scheme of Windows Terminal, and what only this window has. */
export interface Theme {
  readonly name: string;
  readonly background: Colour;
  readonly foreground: Colour;
  readonly cursor?: Colour | undefined;
  readonly selection?: Colour | undefined;
  /** What a program in a terminal can name. Left out is what the file does not say. */
  readonly terminal: Readonly<Partial<Record<TerminalName, Colour>>>;
  readonly window: Readonly<Partial<Record<WindowName, Colour>>>;
  /** What the file says besides, and what it says so of the window. Another program may know it. */
  readonly more: Readonly<Record<string, unknown>>;
  readonly moreOfWindow: Readonly<Record<string, unknown>>;
}

/** Some call it by the other name. */
const ALSO: Readonly<Record<string, string>> = { magenta: 'purple', brightMagenta: 'brightPurple' };
const SOLID = 'a colour such as "#e0787a"';
const VEIL = 'a colour such as "#e0787a", or "#e0787a80" when what lies below shines through';

const unfit = (why: string, { line }: Located): Unfit => new Unfit({ why, line });
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value);

function colourIn(name: string, place: Located): Colour {
  const isIt = isThin(name) ? isColour : isSolid;
  if (typeof place.value !== 'string' || !isIt(place.value)) throw unfit(`"${name}" has to be ${isThin(name) ? VEIL : SOLID}.`, place);
  return inFull(place.value);
}

/** The colours among these fields by the names we know, and all others as they are. */
function coloursIn<Name extends string>(fields: ReadonlyMap<string, Located>, names: readonly Name[]): { readonly known: Readonly<Partial<Record<Name, Colour>>>; readonly more: Readonly<Record<string, unknown>> } {
  const nameOf = (field: string): Name | undefined => names.find((name) => name === (ALSO[field] ?? field));
  const all = [...fields].map(([field, place]) => ({ field, place, name: nameOf(field) }));
  return {
    known: Object.fromEntries(all.flatMap(({ field, place, name }) => (name === undefined ? [] : [[name, colourIn(field, place)]]))) as Partial<Record<Name, Colour>>,
    more: Object.fromEntries(all.flatMap(({ field, place, name }) => (name === undefined ? [[field, place.value]] : []))),
  };
}

/** One line, and no longer than there is room for it. */
export const themeName = (words: string): string => words.replaceAll(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, LONGEST_NAME).trim();

const OWN = ['name', 'background', 'foreground', 'cursorColor', 'selectionBackground', 'window'];
/** A field of the file that is one thing and no other, or is not there. */
function fieldIn(all: Located, field: string, { is, as }: { readonly is: (value: unknown) => boolean; readonly as: string }): Located | undefined {
  const place = all.inside.get(field);
  if (place !== undefined && !is(place.value)) throw unfit(`"${field}" has to be ${as}.`, place);
  return place;
}
const isText = (value: unknown): value is string => typeof value === 'string';

/** Two of its colours it has to name, and everything else follows from those when it does not say it. */
function checked(all: Located, called: string): Theme {
  if (!isRecord(all.value)) throw unfit('A theme has to be something in curly brackets, with a "background" and a "foreground" in it.', all);
  const may = (field: string): Colour | undefined => { const place = all.inside.get(field); return place === undefined ? undefined : colourIn(field, place); };
  const needed = (field: string): Colour => { const colour = may(field); if (colour === undefined) throw unfit(`"${field}" is missing.`, all); return colour; };
  const named = fieldIn(all, 'name', { is: isText, as: 'words in quotation marks' })?.value;
  const ofWindow = coloursIn(fieldIn(all, 'window', { is: isRecord, as: 'something in curly brackets' })?.inside ?? new Map<string, Located>(), WINDOW_NAMES);
  const { known, more } = coloursIn(new Map([...all.inside].filter(([field]) => !OWN.includes(field))), TERMINAL_NAMES);
  return {
    name: themeName(isText(named) ? named : '') || themeName(called), background: needed('background'), foreground: needed('foreground'),
    cursor: may('cursorColor'), selection: may('selectionBackground'), terminal: known, window: ofWindow.known, more, moreOfWindow: ofWindow.more,
  };
}

/** What a file says of a theme, or why nobody can read it and in which line. A file without a name is called as it is. */
export function themeIn(text: string, called: string): { readonly theme: Theme } | { readonly wrong: Wrong } {
  if (text.trim() === '') return { wrong: { why: 'There is nothing in it.', line: null } };
  const read = readJson(text, { isLenient: true });
  if ('wrong' in read) return read;
  try {
    return { theme: checked(read, called) };
  } catch (error) {
    return { wrong: wrongOf(error) };
  }
}

/** The file of a theme. Read again it says the same, and Windows Terminal understands it too. */
export function textOfTheme({ name, background, foreground, cursor, selection, terminal, window, more, moreOfWindow }: Theme): string {
  const ofWindow = { ...window, ...moreOfWindow };
  const inOrder = Object.fromEntries(TERMINAL_NAMES.flatMap((one) => (terminal[one] === undefined ? [] : [[one, terminal[one]]])));
  const kept = {
    name, background, foreground, ...(cursor === undefined ? {} : { cursorColor: cursor }), ...(selection === undefined ? {} : { selectionBackground: selection }),
    ...inOrder, ...(Object.keys(ofWindow).length === 0 ? {} : { window: ofWindow }), ...more,
  };
  return `${JSON.stringify(kept, null, 2)}\n`;
}
