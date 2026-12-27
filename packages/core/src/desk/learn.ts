import type { AgentNews } from '../agent/agent';
import type { Address } from '../terminal/address';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change, find } from './desk';

export type News = AgentNews | { readonly kind: 'ended'; readonly code: number | null; readonly why: string | null };

const sameState = (one: TerminalState, other: TerminalState): boolean => one.kind === other.kind && (one.kind !== 'waiting' || other.kind !== 'waiting' || one.about === other.about);

function enter(desk: Desk, terminal: Terminal, state: TerminalState, now: number): Desk {
  if (sameState(terminal.state, state)) return desk;
  return change(desk, terminal.address, { state, since: terminal.state.kind === state.kind ? terminal.since : now });
}

/** News about a terminal and the desk before it: the desk after it. The very same desk when nothing is new. */
export function learn(desk: Desk, address: Address, news: News, now: number): Desk {
  const terminal = find(desk, address);
  // After the end only a new start counts: what comes now was said before it.
  if (terminal === undefined || terminal.state.kind === 'stopped') return desk;
  switch (news.kind) {
    case 'ended': return change(desk, address, { state: { kind: 'stopped', code: news.code, why: news.why }, since: now });
    case 'conversation': return terminal.conversation?.id === news.id ? desk : change(desk, address, { conversation: { id: news.id } });
    case 'folder': return terminal.folder === news.folder ? desk : change(desk, address, { folder: news.folder });
    case 'state': return enter(desk, terminal, news.state, now);
  }
}
