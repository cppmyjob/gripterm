/** Where a terminal is: on which machine, and its number there. A number is never given twice. */
export interface Address {
  readonly machine: string;
  readonly number: number;
}

/** The address as one word, for a map or a list. */
export const keyOf = ({ machine, number }: Address): string => `${machine}/${number}`;

export const sameAddress = (one: Address, other: Address): boolean => keyOf(one) === keyOf(other);
