import type { Picture } from '@gripterm/protocol';

/** How each of them begins. What a file is called says nothing. */
const BEGINNINGS: readonly (readonly [string, RegExp])[] = [
  ['image/png', /^\u0089PNG\r\n/u],
  ['image/jpeg', /^\u00FF\u00D8\u00FF/u],
  ['image/gif', /^GIF8[79]a/u],
  ['image/webp', /^RIFF[\s\S]{4}WEBP/u],
  // It is a text too. Before its first element there may be a mark, a declaration, notes and a kind.
  ['image/svg+xml', /^(?:\u00EF\u00BB\u00BF)?\s*(?:<\?xml[^>]*>\s*)?(?:<!--(?:(?!-->)[\s\S])*-->\s*|<!DOCTYPE svg[^>[]*(?:\[[^\]]*\]\s*)?>\s*)*<svg[\s>]/iu],
];
/** Enough for what may stand before the first element of a drawing. */
const LOOKED_AT = 4096;

/** The picture in these bytes; null when there is none. */
export function pictureIn(bytes: Buffer): Omit<Picture, 'stamp'> | null {
  const beginning = bytes.toString('latin1', 0, LOOKED_AT);
  const type = BEGINNINGS.find(([, begins]) => begins.test(beginning))?.[0];
  return type === undefined ? null : { type, data: bytes.toString('base64') };
}
