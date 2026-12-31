import { type Desk, type Terminal, keyOf, toClose } from '@gripterm/core';

/** What a log may know about a terminal. */
const inLog = ({ address, state }: Terminal): string => `terminal ${address.number}: ${state.kind}${state.kind === 'stopped' ? ` (code ${state.code ?? 'none'}${state.why === null ? '' : `, ${state.why}`})` : ''}`;

/** Tells which terminals changed what they do, and which are not on the list any more. */
export function changes(): (desk: Desk) => readonly string[] {
  let before = new Map<string, string>();
  let due: readonly string[] = [];
  return (desk) => {
    const now = new Map(desk.terminals.map((terminal) => [keyOf(terminal.address), inLog(terminal)]));
    const fresh = [...now].filter(([key, line]) => before.get(key) !== line).map(([, line]) => line);
    const gone = [...before].filter(([key]) => !now.has(key)).map(([key, line]) => `${line.slice(0, line.indexOf(':'))}: closed${due.includes(key) ? ' by itself' : ''}`);
    before = now;
    due = toClose(desk).map(keyOf);
    return [...fresh, ...gone];
  };
}
