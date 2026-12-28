/**
 * Small checks a letter is held against. What comes over a wire is a guess until
 * every field has been looked at.
 */
export type Check<Value> = (value: unknown) => value is Value;

type Fields<Shape> = { readonly [Name in keyof Shape]-?: Check<Shape[Name]> };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value);

export const text: Check<string> = (value) => typeof value === 'string';
export const yesOrNo: Check<boolean> = (value) => typeof value === 'boolean';
export const whole: Check<number> = (value): value is number => Number.isSafeInteger(value);

export const between = (least: number, most: number): Check<number> => (value): value is number => whole(value) && value >= least && value <= most;
export const count: Check<number> = between(0, Number.MAX_SAFE_INTEGER);
export const word = <Word extends string>(...words: readonly Word[]): Check<Word> => (value): value is Word => (words as readonly unknown[]).includes(value);
export const orNull = <Value>(check: Check<Value>): Check<Value | null> => (value): value is Value | null => value === null || check(value);
/** What an older program has not written yet. */
export const orMissing = <Value>(check: Check<Value>): Check<Value | undefined> => (value): value is Value | undefined => value === undefined || check(value);
export const listOf = <Value>(check: Check<Value>): Check<readonly Value[]> => (value): value is readonly Value[] => Array.isArray(value) && value.every(check);

/** Every field that is known has to be right. A field that is not known is left alone: a newer program may say more. */
export const record = <Shape extends object>(fields: Fields<Shape>): Check<Shape> => {
  const checks = Object.entries<Check<unknown>>(fields);
  return (value): value is Shape => isRecord(value) && checks.every(([name, check]) => check(value[name]));
};

export const oneOf = <Value>(...checks: readonly Check<Value>[]): Check<Value> => (value): value is Value => checks.some((check) => check(value));
