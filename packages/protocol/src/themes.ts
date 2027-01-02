import { AROUND_A_TERMINAL, type Colour, type Look, type OwnTheme, READY, TERMINAL_NAMES, type Theme, type ThemeChoice, WINDOW_NAMES, type WhenTaken, type WindowColours, inUse, isColour, lookOf } from '@gripterm/core';
import { type Check, listOf, orMissing, orNull, record, text, whole, word, yesOrNo } from './shape';

/** Enough of a theme for a small picture of its window. */
export const IN_SMALL = ['base', 'side', 'bar', 'ink', 'dim', 'calls', 'work', 'c-word', 'c-text'] as const;
type InSmall = Readonly<Record<(typeof IN_SMALL)[number], Colour>>;

/** One that the person can choose. */
export interface ThemeView {
  readonly choice: ThemeChoice;
  readonly name: string;
  /** Null as long as nobody could ever read its file. */
  readonly small: InSmall | null;
  /** Why nobody can read the file now, and in which line. Null when somebody can. */
  readonly wrong: { readonly why: string; readonly line: number | null } | null;
}

/** All themes there are, and how the window looks: when a page comes, when the person chooses another one, and when somebody writes into one of the files. */
export interface ThemesLetter {
  readonly kind: 'themes';
  readonly all: readonly ThemeView[];
  readonly choice: ThemeChoice;
  readonly look: Look;
  /** Why it looks as usual although the person has chosen something else. */
  readonly says: string | null;
}

/** Each is worked out once. That takes a while, and somebody may have hundreds of them. */
const KNOWN = new WeakMap<Theme, Look>();
function knownLook(theme: Theme): Look {
  const look = KNOWN.get(theme) ?? lookOf(theme);
  KNOWN.set(theme, look);
  return look;
}
const inSmall = (theme: Theme): InSmall => { const { window } = knownLook(theme); return Object.fromEntries(IN_SMALL.map((name) => [name, window[name]])) as InSmall; };
export function themesLetter(chosen: ThemeChoice, own: readonly OwnTheme[]): ThemesLetter {
  const { theme, choice, says } = inUse(chosen, own);
  return {
    kind: 'themes', choice, says, look: knownLook(theme),
    all: [
      ...Object.entries(READY).map(([id, one]): ThemeView => ({ choice: { kind: 'ready', id }, name: one.name, small: inSmall(one), wrong: null })),
      ...own.map(({ id, theme: one, wrong }): ThemeView => ({ choice: { kind: 'own', id }, name: one?.name ?? id, small: one === null ? null : inSmall(one), wrong })),
    ],
  };
}

const colour: Check<Colour> = (value): value is Colour => text(value) && isColour(value);
const colours = <Name extends string>(...names: readonly Name[]): Check<Readonly<Record<Name, Colour>>> => record<Record<Name, Colour>>(Object.fromEntries(names.map((name) => [name, colour])) as Record<Name, Check<Colour>> as never);
export const themeChoice: Check<ThemeChoice> = record<ThemeChoice>({ kind: word('own', 'ready'), id: text });
const look = record<Look>({ isLight: yesOrNo, window: colours<keyof WindowColours>('base', ...WINDOW_NAMES), terminal: colours(...AROUND_A_TERMINAL, ...TERMINAL_NAMES) });
const themeView = record<ThemeView>({ choice: themeChoice, name: text, small: orNull(colours(...IN_SMALL)), wrong: orNull(record<NonNullable<ThemeView['wrong']>>({ why: text, line: orNull(whole) })) });
export const isThemesLetter: Check<ThemesLetter> = record<ThemesLetter>({ kind: word('themes'), all: listOf(themeView), choice: themeChoice, look, says: orNull(text) });

/** What somebody else can have from the person: a theme, or a workflow. */
export type GivenAway = ThemeChoice | { readonly kind: 'workflow'; readonly id: string };

/** What a page asks about the themes, and about giving away what the person has made. */
export interface AboutThemes {
  /** The file of this theme, and where it lies. One that is there from the beginning lies nowhere. */
  readonly theme: { readonly ask: { readonly theme: ThemeChoice }; readonly told: { readonly path: string | null; readonly text: string } };
  /** One more, as somebody has written it; `called` is for one without a name. When there is one of its name the person says first what becomes of that. */
  readonly 'add-theme': { readonly ask: { readonly text: string; readonly called: string; readonly when?: WhenTaken | undefined }; readonly told: { readonly id: string | null; readonly taken: string | null } };
  /** From now on this is that one. */
  readonly 'change-theme': { readonly ask: { readonly id: string; readonly text: string }; readonly told: object };
  /** Its file goes to where the system keeps what was thrown away. */
  readonly 'drop-theme': { readonly ask: { readonly id: string }; readonly told: object };
  /** The person chooses a folder in a window of the system, and a copy goes there, over nothing. `path` is null when they have thought better of it. */
  readonly 'give-away': { readonly ask: { readonly what: GivenAway }; readonly told: { readonly path: string | null } };
}
type Asks = { readonly [Kind in keyof AboutThemes]: Check<{ readonly kind: Kind } & AboutThemes[Kind]['ask']> };
export const themeQuestions: Asks = {
  theme: record({ kind: word('theme'), theme: themeChoice }),
  'add-theme': record({ kind: word('add-theme'), text, called: text, when: orMissing(word('beside', 'replace')) }),
  'change-theme': record({ kind: word('change-theme'), id: text, text }),
  'drop-theme': record({ kind: word('drop-theme'), id: text }),
  'give-away': record({ kind: word('give-away'), what: record({ kind: word('own', 'ready', 'workflow'), id: text }) }),
};
type Tells = { readonly [Kind in keyof AboutThemes]: Check<{ readonly kind: Kind } & AboutThemes[Kind]['told']> };
export const themeAnswers: Tells = {
  theme: record({ kind: word('theme'), path: orNull(text), text }),
  'add-theme': record({ kind: word('add-theme'), id: orNull(text), taken: orNull(text) }),
  'change-theme': record({ kind: word('change-theme') }),
  'drop-theme': record({ kind: word('drop-theme') }),
  'give-away': record({ kind: word('give-away'), path: orNull(text) }),
};
