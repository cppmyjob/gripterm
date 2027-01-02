import { BLACK, type Colour, WHITE, apart, contrast, greyer, isDark, mix, over, strong, thin, thinner } from './colour';
import { type TerminalName, WINDOW_NAMES, type WindowName } from './names';
import type { Theme } from './theme';
import { sixteenOf } from './themes';

/** Every colour of the window by its name, and the paper below all of them. */
export type WindowColours = Readonly<Record<'base' | WindowName, Colour>>;
type Name = keyof WindowColours;

/** So strong has something to be that is read, something better off with more, and something that is only to be seen (WCAG 2.2, 1.4.3, 1.4.6 and 1.4.11). */
const READ = 4.5;
const WELL_READ = 7;
const SEEN = 3;
/** The browser rounds what shines through, so a little more is needed there. */
const SPARE = 0.05;
/** Nearer to each other than that nobody tells two colours apart at a glance. */
const APART = 0.1;
/** How a colour gives way: step by step. */
const STEPS = 20;

/** Words stand on all of these, the words of a program on the first ones, and what is only to be seen on the first two. */
const PAPERS = ['base', 'side', 'field', 'pick', 'own'] as const;
const IN_A_TEXT = ['base', 'side', 'field', 'pick'] as const;
const BELOW_CARDS = ['base', 'side'] as const;
const CODE = ['c-word', 'c-text', 'c-number', 'c-note', 'c-does', 'c-kind', 'c-field'] as const;
const isOfCode = (name: string): boolean => (CODE as readonly string[]).includes(name);

/** On dark paper and on light, as a part of the whole. */
interface Much { readonly dark: number; readonly light: number }
/** What a colour is when nobody has named it: one of the others, on its way to a second one. */
interface Follows extends Much { readonly from: Name | TerminalName; readonly to: Name }
/** It is as strong as that on each of these papers. */
interface Solid extends Follows { readonly on: readonly Name[]; readonly least: number }
const NOWHERE: readonly Name[] = [];
const LINE = { from: 'field', to: 'ink', on: NOWHERE, least: 0 } as const;
const EDGE = { from: 'field', to: 'ink', on: BELOW_CARDS, least: SEEN } as const;
const WORD = { to: 'ink', on: PAPERS, least: READ } as const;
const IN_CODE = { to: 'ink', on: IN_A_TEXT, least: READ } as const;
const ITSELF = { dark: 0, light: 0 };

type Special = 'bar-hot' | 'bar' | 'calls' | 'dim' | 'field' | 'idle' | 'ink' | 'on-bar' | 'own' | 'pick' | 'side' | 'work';
type ThinName = 'come-line' | 'come' | 'gone-line' | 'gone' | 'here' | 'hit' | 'marked' | 'own-veil' | 'shade-carried' | 'shade-deep' | 'shade-light' | 'shade' | 'veil-hot' | 'veil-thin' | 'veil';
/** One may follow from another one only when that stands above it. */
const SOLID: Readonly<Record<Exclude<WindowName, Special | ThinName | 'bad'>, Solid>> = {
  line: { ...LINE, dark: 0.07, light: 0.1 }, 'line-part': { ...LINE, dark: 0.07, light: 0.1 }, 'line-column': { ...LINE, dark: 0.12, light: 0.16 },
  stage: { ...LINE, dark: 0.17, light: 0.22 }, card: { ...LINE, dark: 0.08, light: 0.1 }, 'card-hot': { ...LINE, dark: 0.27, light: 0.34 }, stub: { ...LINE, dark: 0.22, light: 0.28 },
  edge: { ...EDGE, on: ['side', 'field'], dark: 0.24, light: 0.34 }, 'edge-field': { ...EDGE, dark: 0.28, light: 0.38 }, 'edge-hold': { ...EDGE, dark: 0.4, light: 0.5 },
  been: { ...EDGE, dark: 0.5, light: 0.5 }, way: { ...EDGE, dark: 0.55, light: 0.55 }, 'call-edge': { ...EDGE, from: 'calls', to: 'base', dark: 0.35, light: 0.35 },
  plus: { ...WORD, from: 'green', dark: 0.15, light: 0.15 }, minus: { ...WORD, from: 'red', dark: 0.25, light: 0.25 },
  'git-new': { ...WORD, from: 'green', ...ITSELF }, 'git-added': { ...WORD, from: 'green', dark: 0.25, light: 0.25 }, 'git-changed': { ...WORD, from: 'yellow', ...ITSELF },
  'git-clash': { ...WORD, from: 'red', ...ITSELF }, 'git-ignored': { ...WORD, from: 'ink', to: 'base', dark: 0.42, light: 0.42 },
  'c-word': { ...IN_CODE, from: 'blue', ...ITSELF }, 'c-text': { ...IN_CODE, from: 'green', ...ITSELF }, 'c-number': { ...IN_CODE, from: 'yellow', ...ITSELF }, 'c-note': { ...IN_CODE, from: 'dim', to: 'base', dark: 0.1, light: 0.1 },
  'c-does': { ...IN_CODE, from: 'yellow', dark: 0.4, light: 0.4 }, 'c-kind': { ...IN_CODE, from: 'cyan', ...ITSELF }, 'c-field': { ...IN_CODE, from: 'cyan', dark: 0.5, light: 0.5 },
  file: { ...WORD, from: 'ink', to: 'base', least: SEEN, dark: 0.08, light: 0.08 }, 'hit-now': { ...WORD, from: 'yellow', on: ['base'], ...ITSELF },
};
/** What shines through, and of what there is so much. All these words can be read on it, wherever it lies, also when others lie between it and the paper. */
interface Veil extends Much { readonly of: Name | TerminalName; readonly on: readonly Name[]; readonly words: readonly Name[]; readonly above?: readonly ThinName[] | undefined }
const ON_ALL = { of: 'ink', on: PAPERS, words: ['ink'] } as const;
const BELOW_CODE = { on: ['base'], words: ['ink', ...CODE] } as const;
const SHADE = { of: 'black', on: NOWHERE, words: NOWHERE } as const;
const THIN: Readonly<Record<ThinName, Veil>> = {
  veil: { ...ON_ALL, dark: 0.11, light: 0.11 }, 'veil-thin': { ...ON_ALL, dark: 0.06, light: 0.06 }, 'veil-hot': { ...ON_ALL, dark: 0.2, light: 0.2 }, 'own-veil': { ...ON_ALL, dark: 0.03, light: 0.03 },
  here: { ...BELOW_CODE, of: 'ink', dark: 0.05, light: 0.05 }, marked: { ...BELOW_CODE, of: 'bar', above: ['here'], dark: 0.6, light: 0.3 }, hit: { ...BELOW_CODE, of: 'yellow', above: ['here'], dark: 0.27, light: 0.27 },
  'come-line': { ...BELOW_CODE, of: 'plus', dark: 0.16, light: 0.16 }, come: { ...BELOW_CODE, of: 'plus', above: ['come-line'], dark: 0.3, light: 0.3 }, 'gone-line': { ...BELOW_CODE, of: 'minus', dark: 0.16, light: 0.16 }, gone: { ...BELOW_CODE, of: 'minus', above: ['gone-line'], dark: 0.3, light: 0.3 },
  'shade-light': { ...SHADE, dark: 0.53, light: 0.17 }, shade: { ...SHADE, dark: 0.6, light: 0.2 }, 'shade-deep': { ...SHADE, dark: 0.73, light: 0.27 }, 'shade-carried': { ...SHADE, dark: 0.8, light: 0.33 },
};

/** Every paper that one of them lies on, bare and with what lies between. */
const below = ({ on, above = [] }: Pick<Veil, 'above' | 'on'>, of: (name: Name) => Colour): readonly Colour[] => on.flatMap((paper) => (above.length === 0 ? [of(paper)] : [of(paper), above.reduce((lower, one) => over(of(one), lower), of(paper))]));

/** What lies on the paper is a little nearer to the letters, and then a little nearer to the bar. */
interface Raised { readonly letters: Much; readonly bar: Much }
const RAISED: Readonly<Record<'field' | 'pick' | 'side', Raised>> = {
  side: { letters: { dark: 0.06, light: 0.03 }, bar: { dark: 0.05, light: 0.035 } },
  field: { letters: { dark: 0.115, light: 0.05 }, bar: { dark: 0.09, light: 0.06 } },
  pick: { letters: { dark: 0.15, light: 0.065 }, bar: { dark: 0.18, light: 0.12 } },
};
const OWN = 0.035;
const PRESSED = 0.25;
const USUAL = { bar: '#2e6f8e', dark: { calls: '#ff7a6a', work: '#82c4e0', blue: 0.35 }, light: { calls: '#c8321f', work: '#1f6f93', blue: 0.35 } };
const WORDS = { dim: 0.3, idle: 0.16, warning: 0.35 };
const FIFTHS = 5;
const NEARER: readonly number[] = Array.from({ length: FIFTHS }, (_step, place) => 1 - place / FIFTHS);

const canBeRead = (colour: Colour, papers: readonly Colour[]): boolean => papers.every((paper) => contrast(colour, paper) >= READ);
/** Nobody takes it for a grey of any kind. */
const isOfItsOwn = (colour: Colour): boolean => apart(colour, greyer(colour, 1)) >= APART;
/** From nothing of it to all of it, until it is enough. */
function until(isEnough: (part: number) => boolean): number {
  let step = 0;
  while (step < STEPS && !isEnough(step / STEPS)) step += 1;
  return step / STEPS;
}

/** One theme on its way to a whole window, on this paper. */
class Window {
  private readonly _theme: Theme;
  private readonly _dark: boolean;
  /** First those of the terminal, for what follows from them. */
  private readonly _all: Record<string, Colour>;

  constructor(theme: Theme, base: Colour) {
    this._theme = theme;
    this._dark = isDark(base);
    this._all = { ...sixteenOf(theme), base };
    this._papers(base);
    this._words();
    this._rest();
    const bad = theme.window.bad ?? thin(this._of('calls'), WORDS.warning);
    this._all.bad = over(thinner(bad, { papers: [base], words: [this._of('ink')], least: READ }), base);
  }

  public get colours(): WindowColours {
    return Object.fromEntries(['base', ...WINDOW_NAMES].map((name) => [name, this._of(name)])) as WindowColours;
  }

  /** What follows from those. A program is read below every veil too, and it becomes stronger before a veil becomes weaker: somebody has to see what is marked. */
  private _rest(): void {
    const { window: named } = this._theme;
    const of = (name: Name): Colour => this._of(name);
    const wanted = (name: WindowName, rule: Follows): Colour => named[name] ?? this._following(rule);
    for (const [name, rule] of Object.entries(SOLID) as [WindowName, Solid][]) if (!isOfCode(name)) this._all[name] = this._solid(wanted(name, rule), rule);
    const veils = Object.entries(THIN) as [ThinName, Veil][];
    for (const [name, { of: what, ...much }] of veils) this._all[name] = named[name] ?? thin(what === 'black' && this._dark ? BLACK : this._of(what === 'black' ? 'ink' : what), this._much(much));
    const veiled = veils.filter(([, { words }]) => words.some(isOfCode)).flatMap(([name, veil]) => below(veil, of).map((paper) => over(of(name), paper)));
    for (const name of CODE) this._all[name] = this._solid(wanted(name, SOLID[name]), { ...SOLID[name], least: READ + SPARE }, veiled);
    for (const [name, veil] of veils) this._all[name] = thinner(of(name), { papers: below(veil, of), words: veil.words.map(of), least: READ + SPARE });
  }

  private _of(name: string): Colour {
    return this._all[name] ?? this._theme.foreground;
  }

  private _much({ dark, light }: Much): number {
    return this._dark ? dark : light;
  }

  private _following({ from, to, ...much }: Follows): Colour {
    return mix(this._of(from), this._of(to), this._much(much));
  }

  /** As strong as it has to be on its papers, and on these others. */
  private _solid(colour: Colour, { on, least }: Pick<Solid, 'least' | 'on'>, others: readonly Colour[] = []): Colour {
    return strong(colour, [...on.map((paper) => this._of(paper)), ...others], least) ?? this._of('ink');
  }

  /** When nobody could read on all of it, or the colour that calls would have to be as good as grey for that, all that lies on the paper comes nearer to it. */
  private _papers(base: Colour): void {
    const { foreground, window: named } = this._theme;
    const bar = named.bar ?? USUAL.bar;
    const raised = Object.entries(RAISED).map(([name, { letters, bar: strip }]): readonly [string, Colour] => [name, named[name as WindowName] ?? mix(mix(base, foreground, this._much(letters)), bar, this._much(strip))]);
    const all = [...raised, ['own', named.own ?? mix(raised[0]?.[1] ?? base, foreground, OWN)] as const];
    const near = (part: number): readonly (readonly [string, Colour])[] => all.map(([name, colour]) => [name, mix(colour, base, part)]);
    const isFit = (part: number): boolean => {
      const papers = [base, ...near(part).map(([, colour]) => colour)];
      const calls = strong((this._dark ? USUAL.dark : USUAL.light).calls, papers, READ);
      return calls !== null && isOfItsOwn(calls);
    };
    Object.assign(this._all, Object.fromEntries(near(until(isFit))));
    const onBar = [named['on-bar'], WHITE, BLACK].find((ink) => ink !== undefined && canBeRead(ink, [bar])) ?? BLACK;
    const pressed = named['bar-hot'];
    Object.assign(this._all, { bar, 'on-bar': onBar, 'bar-hot': pressed !== undefined && canBeRead(onBar, [pressed]) ? pressed : mix(bar, isDark(onBar) ? WHITE : BLACK, PRESSED) });
  }

  /** One colour is warm and calls the person. Whatever the letters are, they give way until nobody takes them for it, and when that is not enough it is the usual one. */
  private _words(): void {
    const { foreground, window: named } = this._theme;
    const usual = this._dark ? USUAL.dark : USUAL.light;
    const base = this._of('base');
    const read = (colour: Colour, least = READ): Colour => [least, READ].map((much) => strong(colour, PAPERS.map((paper) => this._of(paper)), much)).find((one) => one !== null) ?? foreground;
    const letters = read(named.ink ?? foreground, WELL_READ);
    const calmed = (colour: Colour, calls: Colour): Colour => greyer(colour, until((part) => apart(greyer(colour, part), calls) >= APART));
    const calls = [named.calls ?? usual.calls].map((one) => read(one)).find(isOfItsOwn) ?? read(usual.calls);
    const ink = read(calmed(letters, calls), WELL_READ);
    const works = [named.work ?? mix(usual.work, this._of('blue'), usual.blue), usual.work, calmed(usual.work, calls)].map((one) => read(one));
    const work = works.find((one) => apart(one, calls) >= APART) ?? ink;
    // On reddish paper what matters less would be as reddish. Then it comes nearer to the other words again.
    const less = (wanted: Colour | undefined, part: number): Colour => [...(wanted === undefined ? [] : [wanted]), ...NEARER.map((left) => mix(ink, base, part * left))].map((one) => read(calmed(one, calls))).find((one) => apart(one, calls) >= APART) ?? ink;
    Object.assign(this._all, { ink, calls, work, dim: less(named.dim, WORDS.dim), idle: less(named.idle, WORDS.idle) });
  }
}

/** What is too weak where it stands, or cannot be told from the colour that calls. Nothing, when all is well. */
export function weakIn(colours: WindowColours): readonly string[] {
  const rules: readonly (readonly [Name, Pick<Solid, 'least' | 'on'>])[] = [
    ...(Object.entries(SOLID) as [WindowName, Solid][]), ...(['ink', 'dim', 'idle', 'calls', 'work'] as const).map((name) => [name, WORD] as const), ['on-bar', { on: ['bar', 'bar-hot'], least: READ }], ['ink', { on: ['bad'], least: READ }],
  ];
  const weak = rules.flatMap(([name, { on, least }]) => on.filter((paper) => contrast(colours[name], colours[paper]) < least).map((paper) => `${name} on ${paper}`));
  const veiled = Object.entries(THIN).flatMap(([veil, { on, above, words }]) => on.flatMap((paper) => {
    const papers = below({ on: [paper], above }, (name) => colours[name]).map((one) => over(colours[veil as ThinName], one));
    return words.filter((word) => papers.some((one) => contrast(colours[word], one) < READ)).map((word) => `${word} on ${veil} on ${paper}`);
  }));
  const warm = (['ink', 'idle', 'dim', 'work'] as const).filter((name) => apart(colours[name], colours.calls) < APART).map((name) => `${name} like calls`);
  return [...weak, ...veiled, ...warm];
}

/** All colours of the window, from the few that somebody has named. What could not be read is moved until it can, and the paper itself when nothing else helps. */
export function windowOf(theme: Theme): WindowColours {
  const end = isDark(theme.background) ? BLACK : WHITE;
  const on = (part: number): WindowColours => new Window(theme, mix(theme.background, end, part)).colours;
  return on(until((part) => weakIn(on(part)).length === 0));
}
