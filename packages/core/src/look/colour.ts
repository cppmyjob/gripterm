/** A colour as a file writes it: `#rgb`, `#rrggbb`, or `#rrggbbaa` when what lies below shines through. */
export type Colour = string;

const SOLID = /^#(?:[\da-f]{3}|[\da-f]{6})$/iu;
const THIN = /^#[\da-f]{8}$/iu;
/** It covers whatever is below. */
export const isSolid = (text: string): boolean => SOLID.test(text);
export const isColour = (text: string): boolean => SOLID.test(text) || THIN.test(text);

interface Rgb { readonly red: number; readonly green: number; readonly blue: number }
/** How light it is, and how far it is from grey in two directions. Equal steps look equal there, so a colour can be made lighter and is the same one still (OKLab, by Björn Ottosson). */
interface Lab { readonly light: number; readonly a: number; readonly b: number }

const HEX = 16;
const MOST = 255;
/** So many digits have all three together when each has only one. */
const SHORT = 3;
const PAIRS = /../gu;
const within = (part: number): number => Math.min(1, Math.max(0, part));
const digits = (part: number): string => Math.round(within(part) * MOST).toString(HEX).padStart(2, '0');

function rgbOf(colour: Colour): Rgb {
  const short = colour.slice(1);
  const [red = 0, green = 0, blue = 0] = ((short.length === SHORT ? short.replaceAll(/./gu, '$&$&') : short).match(PAIRS) ?? []).map((pair) => Number.parseInt(pair, HEX) / MOST);
  return { red, green, blue };
}
const written = ({ red, green, blue }: Rgb): Colour => `#${[red, green, blue].map(digits).join('')}`;
const each = ({ red, green, blue }: Rgb, change: (part: number) => number): Rgb => ({ red: change(red), green: change(green), blue: change(blue) });

/** What a screen makes of a number (IEC 61966-2-1): a straight line for the darkest, and a curve for all others. */
const SCREEN = { straight: 12.92, until: 0.040_45, lightUntil: 0.003_130_8, shift: 0.055, curve: 2.4 };
const toLight = (part: number): number => (part <= SCREEN.until ? part / SCREEN.straight : ((part + SCREEN.shift) / (1 + SCREEN.shift)) ** SCREEN.curve);
const fromLight = (part: number): number => (part <= SCREEN.lightUntil ? part * SCREEN.straight : (1 + SCREEN.shift) * part ** (1 / SCREEN.curve) - SCREEN.shift);

/** So much of each of three goes into another three. */
interface Row { readonly x: number; readonly y: number; readonly z: number }
const TO_EYE = { l: { x: 0.412_221_470_8, y: 0.536_332_536_3, z: 0.051_445_992_9 }, m: { x: 0.211_903_498_2, y: 0.680_699_545_1, z: 0.107_396_956_6 }, s: { x: 0.088_302_461_9, y: 0.281_718_837_6, z: 0.629_978_700_5 } };
const TO_LAB = { light: { x: 0.210_454_255_3, y: 0.793_617_785, z: -0.004_072_046_8 }, a: { x: 1.977_998_495_1, y: -2.428_592_205, z: 0.450_593_709_9 }, b: { x: 0.025_904_037_1, y: 0.782_771_766_2, z: -0.808_675_766 } };
const FROM_LAB = { l: { x: 1, y: 0.396_337_777_4, z: 0.215_803_757_3 }, m: { x: 1, y: -0.105_561_345_8, z: -0.063_854_172_8 }, s: { x: 1, y: -0.089_484_177_5, z: -1.291_485_548 } };
const FROM_EYE = { red: { x: 4.076_741_662_1, y: -3.307_711_591_3, z: 0.230_969_929_2 }, green: { x: -1.268_438_004_6, y: 2.609_757_401_1, z: -0.341_319_396_5 }, blue: { x: -0.004_196_086_3, y: -0.703_418_614_7, z: 1.707_614_701 } };
const sum = ({ x, y, z }: Row, one: number, two: number, three: number): number => x * one + y * two + z * three;
const cubed = (part: number): number => part * part * part;

function labOf(colour: Colour): Lab {
  const { red, green, blue } = each(rgbOf(colour), toLight);
  const [l = 0, m = 0, s = 0] = [TO_EYE.l, TO_EYE.m, TO_EYE.s].map((row) => Math.cbrt(sum(row, red, green, blue)));
  return { light: sum(TO_LAB.light, l, m, s), a: sum(TO_LAB.a, l, m, s), b: sum(TO_LAB.b, l, m, s) };
}
function colourOf({ light, a, b }: Lab): Colour {
  const [l = 0, m = 0, s = 0] = [FROM_LAB.l, FROM_LAB.m, FROM_LAB.s].map((row) => cubed(sum(row, light, a, b)));
  return written(each({ red: sum(FROM_EYE.red, l, m, s), green: sum(FROM_EYE.green, l, m, s), blue: sum(FROM_EYE.blue, l, m, s) }, (part) => fromLight(Math.max(0, part))));
}

/** So much of the other one in this one. Nothing of it leaves this one as it was written. */
export function mix(one: Colour, other: Colour, part: number): Colour {
  if (part <= 0) return one;
  const [from, to] = [labOf(one), labOf(other)];
  const onTheWay = (here: number, there: number): number => here + (there - here) * part;
  return colourOf({ light: onTheWay(from.light, to.light), a: onTheWay(from.a, to.a), b: onTheWay(from.b, to.b) });
}
/** As light as it was, and so much nearer to grey. */
export function greyer(colour: Colour, part: number): Colour {
  const { light, a, b } = labOf(colour);
  return part <= 0 ? colour : colourOf({ light, a: a * (1 - part), b: b * (1 - part) });
}
/** How far two of them are from each other for an eye. */
export function apart(one: Colour, other: Colour): number {
  const [here, there] = [labOf(one), labOf(other)];
  return Math.hypot(here.light - there.light, here.a - there.a, here.b - there.b);
}

/** The same one, and what lies below shines through: 0 is not there, 1 covers all. */
export const thin = (colour: Colour, part: number): Colour => `${written(rgbOf(colour))}${digits(part)}`;
/** How much of it there is. */
const partOf = (colour: Colour): number => (THIN.test(colour) ? Number.parseInt(colour.slice('#rrggbb'.length), HEX) / MOST : 1);
/** With all its digits, and in small letters. */
export const inFull = (colour: Colour): Colour => (THIN.test(colour) ? colour.toLowerCase() : written(rgbOf(colour)));
/** What is seen when a thin colour lies on a paper. A screen mixes them as they are written. */
export function over(veil: Colour, paper: Colour): Colour {
  const [above, below, part] = [rgbOf(veil), rgbOf(paper), partOf(veil)];
  const mixed = (here: number, there: number): number => here * part + there * (1 - part);
  return written({ red: mixed(above.red, below.red), green: mixed(above.green, below.green), blue: mixed(above.blue, below.blue) });
}

/** How much light comes from it, as it counts for reading, and what the room adds to that (WCAG 2.2). */
const READING = { x: 0.2126, y: 0.7152, z: 0.0722 };
const GLARE = 0.05;
function lightOf(colour: Colour): number {
  const { red, green, blue } = each(rgbOf(colour), toLight);
  return sum(READING, red, green, blue);
}
const between = (here: number, there: number): number => (Math.max(here, there) + GLARE) / (Math.min(here, there) + GLARE);
/** From 1, where nobody sees anything, to 21 for black on white. */
export const contrast = (one: Colour, other: Colour): number => between(lightOf(one), lightOf(other));
export const WHITE = '#ffffff';
export const BLACK = '#000000';
/** White can be read on it better than black. */
export const isDark = (paper: Colour): boolean => contrast(paper, WHITE) >= contrast(paper, BLACK);

/** So often half of the way is left: finer than a screen can show. */
const HALVES = 9;
/** The nearest place on the way from 0 to 1 where it is so. At 1 it is, and from the first such place on it stays so. */
function nearest(isSo: (part: number) => boolean): number {
  let [from, to] = [0, 1];
  for (let half = 0; half < HALVES; half += 1) {
    const middle = (from + to) / 2;
    if (isSo(middle)) to = middle;
    else from = middle;
  }
  return to;
}

/** Nothing is as light or as dark as that and has a colour of its own still. */
const PALE = { from: 0.9, over: 0.1 };
const DEEP = { from: 0.3, over: 0.3 };
const fades = (light: number): number => within(Math.min((1 - light) / PALE.over, light / DEEP.over));
/** The same colour, as much lighter or darker as it takes until it is that strong on each of these papers: on dark ones lighter, when that is enough. Null where neither black nor white is. */
export function strong(colour: Colour, papers: readonly Colour[], least: number): Colour | null {
  const lights = papers.map(lightOf);
  const isEnough = (one: Colour): boolean => { const here = lightOf(one); return lights.every((there) => between(here, there) >= least); };
  if (isEnough(colour)) return colour;
  const end = (papers.every(isDark) ? [WHITE, BLACK] : [BLACK, WHITE]).find(isEnough);
  if (end === undefined) return null;
  const { light, a, b } = labOf(colour);
  const on = (part: number): Colour => {
    const now = light + ((end === WHITE ? 1 : 0) - light) * part;
    const left = Math.min(1, fades(now) / Math.max(fades(light), Number.EPSILON));
    return colourOf({ light: now, a: a * left, b: b * left });
  };
  const found = on(nearest((part) => isEnough(on(part))));
  return isEnough(found) ? found : end;
}

/** As much of it as there may be, so that all these words are that strong on every one of these papers with it. */
export function thinner(veil: Colour, { papers, words, least }: { readonly papers: readonly Colour[]; readonly words: readonly Colour[]; readonly least: number }): Colour {
  const [most, lights] = [partOf(veil), words.map(lightOf)];
  const isEnough = (one: Colour): boolean => papers.every((paper) => { const now = lightOf(over(one, paper)); return lights.every((light) => between(light, now) >= least); });
  if (isEnough(veil)) return veil;
  const on = (part: number): Colour => thin(veil, most * (1 - part));
  return on(nearest((part) => isEnough(on(part))));
}
