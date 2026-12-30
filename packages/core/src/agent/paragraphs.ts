/** The frame of a table, or a line across. What stands in it is no sentence. */
const FRAME = /^\s*[\u2500-\u257F]/u;
/** Before a point of a list. */
const POINT = /^\s*(?:[-*\u2022]|\d+[.)])\s+/u;

/** The rows of an answer as text: what stands together is one paragraph, and an empty row or a frame begins the next. */
export function paragraphsOf(rows: readonly string[]): readonly string[] {
  const text = rows.map((row) => (FRAME.test(row) ? '' : row.replace(POINT, '').trim())).join('\n');
  return text.split(/\n{2,}/u).map((paragraph) => paragraph.replaceAll(/\s+/gu, ' ').trim()).filter((paragraph) => paragraph !== '');
}
