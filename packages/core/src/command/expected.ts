/** Whoever waits for more of them wants to talk, and that is another thing. */
const MOST = 8;
/** One word, as it can stand in a line for another agent without meaning anything else there. */
const ONE_WORD = /^[\p{L}\p{N}]{1,16}$/u;

/** The answers somebody waits for who opens a terminal, or why nobody could give them. */
export function asExpected(answers: readonly string[]): { readonly expected: readonly string[] } | { readonly refused: string } {
  const expected = answers.map((one) => one.trim());
  const isRight = expected.length <= MOST && expected.every((one) => ONE_WORD.test(one));
  return isRight ? { expected } : { refused: `Wait for at most ${MOST} answers, each of them one word of at most 16 letters or digits, for example passed and failed.` };
}

/** The one of them that is meant, as it was named. */
export const oneOfThem = (expected: readonly string[], answer: string): string | undefined => expected.find((one) => one.toLowerCase() === answer.trim().toLowerCase());
