import { type Address, type Desk, type Done, type StageTime, boardOf, isSameName } from '@gripterm/core';
import { address } from './address';
import { type Check, count, listOf, record, text } from './shape';

/** A piece of work in the list of what is done. */
export interface DoneView {
  readonly address: Address;
  readonly name: string;
  /** So long ago the person has called it done. */
  readonly agoMs: number;
  /** How long it was where. Empty when nobody knows. */
  readonly stages: readonly StageTime[];
}
export const isDoneView: Check<DoneView> = record<DoneView>({ address, name: text, agoMs: count, stages: listOf(record<StageTime>({ name: text, ms: count, times: count })) });

/** What was done before that is only shown to whoever asks for it: thirty days. */
const LATELY_MS = 2_592_000_000;
/** And then so many of them at once. */
const MOST_AT_ONCE = 50;

const agoOf = ({ at }: Done, now: number): number => Math.max(0, now - at);
const isLate = (one: Done, now: number): boolean => agoOf(one, now) < LATELY_MS;
/** In a year there are many of them, and only few workflows. */
const byWorkflow = (desk: Desk): ReadonlyMap<string, readonly Done[]> => Map.groupBy(boardOf(desk).done, ({ card }) => card.stands.at?.workflow ?? '');
const allIn = (all: ReadonlyMap<string, readonly Done[]>, workflow: string): readonly Done[] => [...all].flatMap(([name, those]) => (isSameName(name, workflow) ? those : []));

/** So many pieces of work were done of late in the workflow one asks for. Null when nothing ever was. */
export function countsLately(desk: Desk, now: number): (workflow: string) => number | null {
  const all = byWorkflow(desk);
  return (workflow) => { const there = allIn(all, workflow); return there.length === 0 ? null : there.filter((one) => isLate(one, now)).length; };
}

/** What was done there, the last one first: of late, or the last ones when there is nothing of late, or what lies behind the one with that number. */
export function doneIn(desk: Desk, { workflow, behind }: { readonly workflow: string; readonly behind: number | null }, now: number): { readonly done: readonly DoneView[]; readonly isMore: boolean } {
  const all = allIn(byWorkflow(desk), workflow).toSorted((one, other) => other.at - one.at);
  const from = behind === null ? 0 : all.findIndex(({ card }) => card.address.number === behind) + 1;
  const to = (behind === null ? all.filter((one) => isLate(one, now)).length : 0) || from + MOST_AT_ONCE;
  const done = all.slice(from, to).map((one) => ({ address: one.card.address, name: one.card.name, agoMs: agoOf(one, now), stages: one.stages }));
  return { done, isMore: all.length > to };
}
