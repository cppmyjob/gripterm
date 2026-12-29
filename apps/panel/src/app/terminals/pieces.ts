/** A text in three pieces: before what is sought, that, and after it. */
export type Pieces = readonly [string, string, string];

export function inPieces(text: string, sought: string): Pieces {
  const at = sought === '' ? -1 : text.toLowerCase().indexOf(sought.toLowerCase());
  return at === -1 ? [text, '', ''] : [text.slice(0, at), text.slice(at, at + sought.length), text.slice(at + sought.length)];
}
