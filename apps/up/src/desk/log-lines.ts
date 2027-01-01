import { type Desk, type Terminal, keyOf, toClose } from '@gripterm/core';
import { moves } from '../board/moves-in-log';

/** What a log may know about a terminal. */
const inLog = ({ address, state }: Terminal): string => `terminal ${address.number}: ${state.kind}${state.kind === 'stopped' ? ` (code ${state.code ?? 'none'}${state.why === null ? '' : `, ${state.why}`})` : ''}`;

/** Tells which terminals changed what they do, which are not on the list any more, and which have come to another stage. The program begins with `first`. */
export function changes(first: Desk): (desk: Desk) => readonly string[] {
  let before = new Map<string, string>();
  let due: readonly string[] = [];
  const moved = moves(first);
  return (desk) => {
    const now = new Map(desk.terminals.map((terminal) => [keyOf(terminal.address), inLog(terminal)]));
    const fresh = [...now].filter(([key, line]) => before.get(key) !== line).map(([, line]) => line);
    const gone = [...before].filter(([key]) => !now.has(key)).map(([key, line]) => `${line.slice(0, line.indexOf(':'))}: closed${due.includes(key) ? ' by itself' : ''}`);
    before = now;
    due = toClose(desk).map(keyOf);
    return [...fresh, ...gone, ...moved(desk)];
  };
}
