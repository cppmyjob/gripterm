import type { Seen } from '@gripterm/core';

/** The second one stands there when it was told to try as hard as it can. */
const SIGN = /^[\u203A\u00BB](?=\s|$)/u;
const ENDS = /^(?:\s*$|\u2500{3})/u;

/**
 * What somebody has begun to write to Codex; null when it asks something. The sign stands
 * before older words too, and before the answer that is chosen. But only where one writes
 * the cursor is seen.
 */
export function lineOnScreen({ rows, written, cursor }: Seen): string | null {
  if (cursor === null) return null;
  const from = rows.findLastIndex((row, place) => place <= cursor && SIGN.test(row));
  if (from === -1) return null;
  const below = rows.findIndex((row, place) => place > cursor && ENDS.test(row));
  return written.slice(from, below === -1 ? undefined : below).join('\n').replace(SIGN, '').trim();
}
