import type { Author, Command, Deed } from '../command/command';
import { type Address, sameAddress } from '../terminal/address';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change, find } from './desk';
import { nameFor } from './names';

/** What has to be done in the world. The program does it and decides nothing. */
export type Effect =
  | { readonly kind: 'start' | 'stop'; readonly terminal: Address }
  | { readonly kind: 'type'; readonly terminal: Address; readonly text: string };

export type Outcome =
  | { readonly kind: 'done'; readonly desk: Desk; readonly effects: readonly Effect[]; readonly opened: Address | null }
  /** Written for the person who wanted it. */
  | { readonly kind: 'refused'; readonly why: string };

export interface Now {
  readonly now: number;
  /** The agents this program knows, by their short words. */
  readonly agents: readonly string[];
}

const NOT_HERE = 'This terminal is not here any more.';
const refused = (why: string): Outcome => ({ kind: 'refused', why });
const done = (desk: Desk, ...effects: readonly Effect[]): Outcome => ({ kind: 'done', desk, effects, opened: null });

/** From anywhere else only what a file on this disk describes may be started. There are no such files yet. */
const mayStart = (by: Author): boolean => by.kind === 'person' && by.at === 'here';

function open(desk: Desk, by: Author, deed: Extract<Deed, { kind: 'open' }>, { now, agents }: Now): Outcome {
  if (!mayStart(by)) return refused('Only a person at this computer can start this.');
  if (!agents.includes(deed.agent)) return refused(`This program does not know the agent "${deed.agent}".`);
  const address = { machine: desk.machine.id, number: desk.nextNumber };
  const terminal: Terminal = {
    address,
    name: nameFor(deed.name, deed.folder, desk.terminals.map(({ name }) => name)),
    agent: deed.agent,
    folder: deed.folder,
    state: { kind: 'starting' },
    since: now,
    conversation: null,
  };
  return { kind: 'done', desk: { ...desk, nextNumber: desk.nextNumber + 1, terminals: [...desk.terminals, terminal] }, effects: [{ kind: 'start', terminal: address }], opened: address };
}

function rename(desk: Desk, terminal: Terminal, wanted: string): Outcome {
  if (wanted.trim() === '') return refused('A name cannot be empty.');
  const others = desk.terminals.filter(({ address }) => !sameAddress(address, terminal.address));
  return done(change(desk, terminal.address, { name: nameFor(wanted, terminal.folder, others.map(({ name }) => name)) }));
}

/** The place is named by the neighbour and not by a number: while the person was dragging, somebody else may have come or gone. */
function move(desk: Desk, terminal: Terminal, before: Address | null): Outcome {
  if (before !== null && sameAddress(before, terminal.address)) return done(desk);
  const others = desk.terminals.filter((other) => other !== terminal);
  const place = before === null ? others.length : others.findIndex(({ address }) => sameAddress(address, before));
  return place === -1 ? refused(NOT_HERE) : done({ ...desk, terminals: others.toSpliced(place, 0, terminal) });
}

function restart(desk: Desk, by: Author, terminal: Terminal, { fresh, now }: { readonly fresh: boolean; readonly now: number }): Outcome {
  if (!mayStart(by)) return refused('Only a person at this computer can start this.');
  if (terminal.state.kind !== 'stopped') return refused('It is running already.');
  const conversation = fresh ? null : terminal.conversation;
  return done(change(desk, terminal.address, { state: { kind: 'starting' }, since: now, conversation }), { kind: 'start', terminal: terminal.address });
}

function type(desk: Desk, terminal: Terminal, text: string): Outcome {
  if (terminal.state.kind === 'stopped') return refused('Nothing is running here. Start it again first.');
  return done(desk, { kind: 'type', terminal: terminal.address, text });
}

/** A command and the desk before it: the desk after it and what has to be done, or why not. */
export function obey(desk: Desk, { by, deed }: Command, now: Now): Outcome {
  if (deed.kind === 'open') return open(desk, by, deed, now);
  const terminal = find(desk, deed.terminal);
  if (terminal === undefined) return refused(NOT_HERE);
  switch (deed.kind) {
    case 'close': return done({ ...desk, terminals: desk.terminals.filter((other) => other !== terminal) }, { kind: 'stop', terminal: terminal.address });
    case 'rename': return rename(desk, terminal, deed.name);
    case 'move': return move(desk, terminal, deed.before);
    case 'restart': return restart(desk, by, terminal, { fresh: deed.fresh, now: now.now });
    case 'type': return type(desk, terminal, deed.text);
  }
}
