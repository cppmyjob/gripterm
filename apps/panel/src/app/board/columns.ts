import { isSameName } from '@gripterm/core';
import type { WorkflowView } from '@gripterm/protocol';
import type { Card } from './cards';

/** The last column: whoever or whatever does not take part in the workflow, a release for example. Nobody can be called so: a name is one line. */
export const OTHER = '\n';
/** Above it, and in the file for its width. */
export const OTHER_NAME = 'Other';

type People = Pick<WorkflowView, 'people'>;
/** In whose column somebody stands who is waited for. */
export const columnFor = ({ people }: People, who: string): string => people.find((one) => isSameName(one, who)) ?? OTHER;

/** In whose column a card stands: null is that of the person, or else that of the first one it waits for. */
export function holderOf({ awaits: [first] }: Pick<Card, 'awaits'>, workflow: People): string | null {
  return first === undefined ? null : columnFor(workflow, first.who);
}

/** Those who have a column beside that of the person. The last one is there only as long as something else is waited for. */
export function othersIn(workflow: People, cards: readonly Pick<Card, 'awaits'>[]): readonly string[] {
  const isOther = cards.some(({ awaits }) => awaits.some(({ who }) => columnFor(workflow, who) === OTHER));
  return [...workflow.people, ...(isOther ? [OTHER] : [])];
}

/** "PM 2, QA": whom these wait for, and how many of them. */
export function inCounts(cards: readonly Pick<Card, 'awaits'>[]): string {
  const counts = new Map<string, { readonly who: string; readonly count: number }>();
  for (const { who } of cards.flatMap(({ awaits }) => awaits)) { const key = who.toLowerCase(); counts.set(key, { who: counts.get(key)?.who ?? who, count: (counts.get(key)?.count ?? 0) + 1 }); }
  return [...counts.values()].toSorted((one, other) => other.count - one.count).map(({ who, count }) => (count > 1 ? `${who} ${count}` : who)).join(', ');
}
