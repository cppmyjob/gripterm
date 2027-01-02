import type { Wrong } from '../board/json';
import { LONGEST_NAME, isSameName } from '../board/workflow';
import { freeName } from '../files/free-name';
import { type Theme, themeIn } from './theme';
import { GRIPTERM, READY, isReady } from './themes';

/** A theme of the person, in a file of its own. `theme` is the last one that somebody could read there. */
export interface OwnTheme {
  /** The name of the file without its ending. */
  readonly id: string;
  readonly theme: Theme | null;
  readonly wrong: Wrong | null;
}

/** What the file says now. One that nobody can read any more looks as it did before. */
export function ownThemeOf(id: string, text: string, before?: OwnTheme): OwnTheme {
  const read = themeIn(text, id);
  return 'theme' in read ? { id, theme: read.theme, wrong: null } : { id, theme: before?.theme ?? null, wrong: read.wrong };
}

/** Which look the window has: one of those that are there from the beginning, or one of the person. An own one may be called like one of the others. */
export interface ThemeChoice {
  readonly kind: 'own' | 'ready';
  readonly id: string;
}
export const USUAL_THEME: ThemeChoice = { kind: 'ready', id: 'gripterm' };

/** The theme that is meant; null when there is none any more, or none that could be read. */
export function themeOf({ kind, id }: ThemeChoice, own: readonly OwnTheme[]): Theme | null {
  if (kind === 'ready') return isReady(id) ? READY[id] : null;
  return own.find((one) => isSameName(one.id, id))?.theme ?? null;
}

/** How the window looks now, and what the person has to hear about that: the file of their theme may have gone, or they have come with the settings of another computer. */
export function inUse(choice: ThemeChoice, own: readonly OwnTheme[]): { readonly theme: Theme; readonly choice: ThemeChoice; readonly says: string | null } {
  const theme = themeOf(choice, own);
  return theme === null ? { theme: GRIPTERM, choice: USUAL_THEME, says: `The theme \u201C${choice.id}\u201D is not here, so the window looks as usual.` } : { theme, choice, says: null };
}

/** What becomes of a theme that somebody brings, when there is one of this name already. */
export type WhenTaken = 'beside' | 'replace';
/** This name, or nearly this one when there is a theme that is called so. */
export function freeThemeName(name: string, taken: readonly string[]): string {
  for (let more = 1; ; more += 1) {
    const other = more === 1 ? name : `${name.slice(0, LONGEST_NAME - ` ${more}`.length)} ${more}`;
    if (!taken.some((one) => isSameName(one, other))) return other;
  }
}
/** What the themes of the person are called. */
const namesOf = (own: readonly OwnTheme[]): readonly string[] => own.flatMap(({ theme }) => (theme === null ? [] : [theme.name]));

/** The themes of the person with one more, or with this one in the place of the other of that name. When nobody has said which, it is only told that the name is taken. */
export function withTheme(own: readonly OwnTheme[], theme: Theme, when: WhenTaken | null): { readonly after: readonly OwnTheme[]; readonly id: string } | { readonly taken: string } {
  const like = own.find((one) => one.theme !== null && isSameName(one.theme.name, theme.name));
  if (like !== undefined && when === null) return { taken: theme.name };
  if (like !== undefined && when === 'replace') return { after: own.map((one) => (one === like ? { id: like.id, theme, wrong: null } : one)), id: like.id };
  const named = like === undefined ? theme : { ...theme, name: freeThemeName(theme.name, namesOf(own)) };
  const id = freeName(named.name, { taken: own.map((one) => one.id), usual: 'theme' });
  return { after: [...own, { id, theme: named, wrong: null }], id };
}
/** The themes of the person when this one is another one from now on, or why it cannot be. Two that are called alike nobody could tell apart. */
export function withOther(own: readonly OwnTheme[], id: string, theme: Theme): { readonly after: readonly OwnTheme[] } | { readonly refused: string } {
  const rest = own.filter((one) => one.id !== id);
  if (rest.length === own.length) return { refused: 'This theme is not here any more.' };
  if (namesOf(rest).some((name) => isSameName(name, theme.name))) return { refused: `Another one is called \u201C${theme.name}\u201D already.` };
  return { after: own.map((one) => (one.id === id ? { id, theme, wrong: null } : one)) };
}
