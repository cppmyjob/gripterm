import type { AgentNews } from '../agent/agent';
import type { Address } from '../terminal/address';
import type { TerminalState } from '../terminal/state';
import { NO_PLACES, withFound, withoutGone } from '../terminal/places';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change, find } from './desk';
import { findLeaving } from './leaving';
import { nameFor } from './names';

/** Where an agent works. The files it has named are looked for on the disk, and that takes a moment. */
type NewsOfPlaces =
  /** All folders it has named files in since the program was started, the last one first. */
  | { readonly kind: 'works-in'; readonly folders: readonly string[] }
  /** This one is not on the disk any more. */
  | { readonly kind: 'folder-gone'; readonly folder: string };

export type News =
  | AgentNews
  | NewsOfPlaces
  /** The person has begun to write to the agent and has not sent it; or it is sent, or taken away. */
  | { readonly kind: 'line'; readonly isBegun: boolean }
  | { readonly kind: 'ended'; readonly code: number | null; readonly why: string | null };

const sameState = (one: TerminalState, other: TerminalState): boolean => one.kind === other.kind && (one.kind !== 'waiting' || other.kind !== 'waiting' || one.about === other.about);

function enter(desk: Desk, terminal: Terminal, state: TerminalState, now: number): Desk {
  if (sameState(terminal.state, state)) return desk;
  return change(desk, terminal.address, { state, since: terminal.state.kind === state.kind ? terminal.since : now });
}

const isAboutPlaces = (news: News): news is NewsOfPlaces => news.kind === 'works-in' || news.kind === 'folder-gone';

function learnPlaces(desk: Desk, { address, places: before = NO_PLACES }: Terminal, news: NewsOfPlaces): Desk {
  const places = news.kind === 'works-in' ? withFound(before, news.folders) : withoutGone(before, news.folder);
  return places === before ? desk : change(desk, address, { places });
}

/** Two terminals with one name nobody can tell apart, so it may get a number here that it does not have there. */
function rename(desk: Desk, terminal: Terminal, wanted: string): Desk {
  const others = desk.terminals.filter((other) => other !== terminal);
  const name = nameFor(wanted, terminal.folder, others.map((other) => other.name));
  return terminal.name === name ? desk : change(desk, terminal.address, { name });
}

const learnLine = (desk: Desk, { address, begun = false }: Terminal, isBegun: boolean): Desk => (begun === isBegun ? desk : change(desk, address, { begun: isBegun }));

function learnRun(desk: Desk, terminal: Terminal, news: Exclude<News, NewsOfPlaces>, now: number): Desk {
  const { address } = terminal;
  switch (news.kind) {
    // What was not sent is gone with the program.
    case 'ended': return change(desk, address, { state: { kind: 'stopped', code: news.code, why: news.why }, since: now, begun: false });
    case 'line': return learnLine(desk, terminal, news.isBegun);
    case 'conversation': return terminal.conversation?.id === news.id ? desk : change(desk, address, { conversation: { id: news.id } });
    case 'name': return rename(desk, terminal, news.name);
    case 'folder': return terminal.folder === news.folder ? desk : change(desk, address, { folder: news.folder });
    case 'state': return enter(desk, terminal, news.state, now);
  }
}

/** One that is leaving goes on for a moment, and may come back. */
function learnLeaving(desk: Desk, address: Address, news: News, now: number): Desk {
  const { leaving = [] } = desk;
  const left = findLeaving(desk, address);
  if (left === undefined) return desk;
  const [terminal = left.terminal] = learn({ ...desk, terminals: [left.terminal], leaving: [] }, address, news, now).terminals;
  return terminal === left.terminal ? desk : { ...desk, leaving: leaving.map((one) => (one === left ? { ...left, terminal } : one)) };
}

/** News about a terminal and the desk before it: the desk after it. The very same desk when nothing is new. */
export function learn(desk: Desk, address: Address, news: News, now: number): Desk {
  const terminal = find(desk, address);
  if (terminal === undefined) return learnLeaving(desk, address, news, now);
  // Also after the end: what it has named before that is found on the disk a moment later.
  if (isAboutPlaces(news)) return learnPlaces(desk, terminal, news);
  // After the end only a new start counts: what comes now was said before it.
  return terminal.state.kind === 'stopped' ? desk : learnRun(desk, terminal, news, now);
}
