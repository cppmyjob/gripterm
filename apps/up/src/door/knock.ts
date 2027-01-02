import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Address } from '@gripterm/core';

/** Far more than the longest words somebody may give to a new agent. */
const LONGEST = 1_048_576;

export const OK = 200;
export const NO_LETTER = 400;
const WHO_ARE_YOU = 401;
const NOT_YOU = 403;
export const ONLY_LETTERS = 405;
const TOO_LONG = 413;
const FALLEN = 500;

/** Whatever goes wrong with a letter ends with it and not with the program: a caller may hang up in the middle of a word. */
export async function withCare(response: ServerResponse, hears: () => Promise<void>): Promise<void> {
  try {
    await hears();
  } catch {
    if (!response.headersSent) response.writeHead(FALLEN);
    response.end();
  }
}

/** All of what somebody says, or null when it is more than there can be to say. */
async function wordsOf(request: IncomingMessage): Promise<string | null> {
  const pieces: Buffer[] = [];
  let length = 0;
  for await (const piece of request as AsyncIterable<Buffer>) {
    length += piece.length;
    if (length <= LONGEST) pieces.push(piece);
  }
  return length > LONGEST ? null : Buffer.concat(pieces).toString();
}

/** What somebody says here and in which terminal they are, or with which number they are sent away. The program of an agent names no page it comes from. A browser always does. */
export async function knock(request: IncomingMessage, whose: (key: string) => Address | null): Promise<{ readonly by: Address; readonly words: string } | { readonly status: number }> {
  const words = await wordsOf(request);
  const { method, headers } = request;
  if (headers.origin !== undefined) return { status: NOT_YOU };
  const by = whose((headers.authorization ?? '').replace(/^Bearer /u, ''));
  if (by === null) return { status: WHO_ARE_YOU };
  if (method !== 'POST') return { status: ONLY_LETTERS };
  return words === null ? { status: TOO_LONG } : { by, words };
}

/** What stands in a letter; null when it is none. */
export function letterIn<Letter>(words: string, isOne: (value: unknown) => value is Letter): Letter | null {
  try {
    const letter: unknown = JSON.parse(words);
    return isOne(letter) ? letter : null;
  } catch {
    return null;
  }
}
