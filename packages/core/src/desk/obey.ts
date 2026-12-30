import type { Author, Command, Deed } from '../command/command';
import { asWords } from '../command/first-words';
import { wayTo } from '../files/paths';
import { type Address, sameAddress } from '../terminal/address';
import { NO_PLACES, withAdded, withDropped, withSeen } from '../terminal/places';
import { reasonShown } from '../terminal/reason';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change, find, holderOf } from './desk';
import { LEAVES_AFTER_MS, findLeaving, withLeaving, withoutLeaving } from './leaving';
import { asNote, nameFor } from './names';
import { withoutTurn } from './turns';
import { withVisited, withoutVisited } from './visited';

/** What has to be done in the world. The program does it and decides nothing. */
export type Effect =
  | { readonly kind: 'start'; readonly terminal: Address }
  | { readonly kind: 'stop'; readonly terminal: Address }
  /** Is the end of the last answer to be seen on its screen? */
  | { readonly kind: 'look'; readonly terminal: Address }
  /** Closes it when so much time is over, unless it stays after all. */
  | { readonly kind: 'close-later'; readonly terminal: Address; readonly afterMs: number }
  | { readonly kind: 'stay'; readonly terminal: Address }
  | { readonly kind: 'type'; readonly terminal: Address; readonly text: string }
  | { readonly kind: 'put'; readonly terminal: Address; readonly text: string; readonly send: boolean };

export type Outcome =
  | { readonly kind: 'done'; readonly desk: Desk; readonly effects: readonly Effect[]; readonly opened: Address | null }
  /** Written for the person who wanted it. */
  | { readonly kind: 'refused'; readonly why: string };

export interface Now {
  readonly now: number;
  /** The agents this program knows, by their short words. */
  readonly agents: readonly string[];
}

/** Each of them is looked at whenever the agent has done something. */
const MOST_ADDED = 20;
/** One line of a person. An agent takes a longer one for something that was pasted, and shows only that. */
const MOST_SENT = 500;
const NOT_HERE = 'This terminal is not here any more.';
const NOTHING_RUNS = 'Nothing is running here. Start it again first.';
/** Whatever is put into the line of one that asks may be taken for the answer. */
const TAKES_NOTHING: Readonly<Partial<Record<TerminalState['kind'], string>>> = {
  stopped: NOTHING_RUNS,
  starting: 'The agent is only starting. Wait a moment.',
  waiting: 'The agent asks something. Answer it in its terminal first.',
  unclear: 'Nobody can say what the agent is doing now. Have a look at its terminal.',
};
const refused = (why: string): Outcome => ({ kind: 'refused', why });
const done = (desk: Desk, ...effects: readonly Effect[]): Extract<Outcome, { kind: 'done' }> => ({ kind: 'done', desk, effects, opened: null });

type Opening = Extract<Deed, { kind: 'open' }>;

/** From anywhere else only what a file on this disk describes may be started. There are no such files yet. */
const mayStart = (by: Author): boolean => by.kind === 'person' && by.at === 'here';

function newTerminal({ machine, nextNumber, terminals }: Desk, { name, agent, folder, conversation, words = '' }: Opening, now: number): Terminal {
  const written = name.trim();
  const id = conversation?.id ?? null;
  return {
    address: { machine: machine.id, number: nextNumber },
    name: nameFor(written || (conversation?.called ?? ''), folder, terminals.map((other) => other.name)),
    agent,
    folder,
    state: { kind: 'starting' },
    since: now,
    conversation: id === null ? null : { id },
    ...(written === '' ? {} : { written: { name: written, at: now, conversation: id, isKnown: false } }),
    ...(words === '' ? {} : { firstWords: words }),
  };
}

/** Whoever goes on with a conversation that is there already is led to it. What they wanted to say first is not lost on the way: they hear where it belongs. */
function open(desk: Desk, by: Author, deed: Opening, { now, agents }: Now): Outcome {
  if (!mayStart(by)) return refused('Only a person at this computer can start this.');
  if (!agents.includes(deed.agent)) return refused(`This program does not know the agent "${deed.agent}".`);
  const there = deed.conversation === undefined ? undefined : holderOf(desk, deed.agent, deed.conversation.id);
  const first = asWords(deed.words ?? '');
  if ('refused' in first) return refused(first.refused);
  if (there !== undefined && first.words !== '') return refused(`This conversation is open already, in "${there.name}". Write your words there.`);
  if (there !== undefined) return find(desk, there.address) === undefined ? bringBack(desk, there.address) : { ...done(desk), opened: there.address };
  const terminal = newTerminal(desk, { ...deed, ...first }, now);
  const { address } = terminal;
  return { kind: 'done', desk: { ...desk, nextNumber: desk.nextNumber + 1, terminals: [...desk.terminals, terminal], visited: withVisited(desk, deed.folder, now) }, effects: [{ kind: 'start', terminal: address }], opened: address };
}

const namesBeside = (desk: Desk, terminal: Terminal): readonly string[] => desk.terminals.filter((other) => other !== terminal).map(({ name }) => name);

/** Also the name it has already is a word of the person now: whoever has made it up may not take it away any more. */
function rename(desk: Desk, terminal: Terminal, wanted: string, now: number): Outcome {
  const { address, folder, conversation } = terminal;
  const name = wanted.trim();
  if (name === '') return refused('A name cannot be empty.');
  return done(change(desk, address, { name: nameFor(name, folder, namesBeside(desk, terminal)), written: { name, at: now, conversation: conversation?.id ?? null, isKnown: false } }));
}

function letGo(desk: Desk, terminal: Terminal, now: number): Outcome {
  const { address } = terminal;
  return done({ ...desk, terminals: desk.terminals.filter((other) => other !== terminal), leaving: withLeaving(desk, terminal, now) }, { kind: 'close-later', terminal: address, afterMs: LEAVES_AFTER_MS });
}

/** To where it stood: above the nearest of those below it who is still there. Meanwhile somebody else may have got its name. */
function bringBack(desk: Desk, wanted: Address): Outcome {
  const left = findLeaving(desk, wanted);
  if (left === undefined) return refused(NOT_HERE);
  const { terminal, below } = left;
  const [place = desk.terminals.length] = below.map((address) => desk.terminals.findIndex((other) => sameAddress(other.address, address))).filter((found) => found !== -1);
  const back = { ...terminal, name: nameFor(terminal.name, terminal.folder, desk.terminals.map(({ name }) => name)) };
  const terminals = desk.terminals.toSpliced(place, 0, back);
  return { kind: 'done', desk: { ...desk, terminals, leaving: withoutLeaving(desk, left) }, effects: [{ kind: 'stay', terminal: wanted }], opened: wanted };
}

/** The place is named by the neighbour and not by a number: while the person was dragging, somebody else may have come or gone. */
function move(desk: Desk, terminal: Terminal, before: Address | null): Outcome {
  if (before !== null && sameAddress(before, terminal.address)) return done(desk);
  const others = desk.terminals.filter((other) => other !== terminal);
  const place = before === null ? others.length : others.findIndex(({ address }) => sameAddress(address, before));
  return place === -1 ? refused(NOT_HERE) : done({ ...desk, terminals: others.toSpliced(place, 0, terminal) });
}

function addFolder(desk: Desk, { address, places = NO_PLACES }: Terminal, folder: string): Outcome {
  if (places.added.length >= MOST_ADDED) return refused(`You have added ${MOST_ADDED} folders here. Take one away first.`);
  return done(change(desk, address, { places: withAdded(places, folder) }));
}

function dropFolder(desk: Desk, { address, folder: own, places = NO_PLACES }: Terminal, folder: string): Outcome {
  if (wayTo(folder, own) !== null) return refused('The terminal was opened in this folder, so it stays.');
  return done(change(desk, address, { places: withDropped(places, folder) }));
}

function restart(desk: Desk, by: Author, terminal: Terminal, { fresh, now }: { readonly fresh: boolean; readonly now: number }): Outcome {
  if (!mayStart(by)) return refused('Only a person at this computer can start this.');
  if (terminal.state.kind !== 'stopped') return refused('It is running already.');
  // In a fresh conversation nobody has said a word, so it is not called anything yet.
  const anew = { conversation: null, reason: null, restedSince: null, ...(terminal.written ? {} : { name: nameFor('', terminal.folder, namesBeside(desk, terminal)) }) };
  return done(change(desk, terminal.address, { state: { kind: 'starting' }, since: now, ...withoutTurn(terminal), ...(fresh ? anew : {}) }), { kind: 'start', terminal: terminal.address });
}

/** Only what stands in the list: below the own word of the agent nobody sees what they would take away. */
function dismiss(desk: Desk, terminal: Terminal): Outcome {
  const kind = reasonShown(terminal)?.kind ?? 'unseen';
  return done(kind === 'unseen' ? desk : change(desk, terminal.address, { reason: null }));
}

/** While its program only starts there is nothing on the screen that somebody could have seen. */
const look = (desk: Desk, terminal: Terminal): Outcome => (reasonShown(terminal)?.kind === 'unseen' && terminal.state.kind !== 'starting' ? done(desk, { kind: 'look', terminal: terminal.address }) : done(desk));

function type(desk: Desk, terminal: Terminal, text: string): Outcome {
  if (terminal.state.kind === 'stopped') return refused(NOTHING_RUNS);
  return done(desk, { kind: 'type', terminal: terminal.address, text });
}

function put(desk: Desk, { address, state }: Terminal, { text, send }: { readonly text: string; readonly send: boolean }): Outcome {
  const why = TAKES_NOTHING[state.kind] ?? (send && state.kind === 'working' ? 'The agent is still working. Send it when its turn is over.' : null);
  if (why !== null) return refused(why);
  // A sign that is a key would do something there.
  if (/^\s*$|\p{Cc}/u.test(text)) return refused('Only a line of text can be put there.');
  if (send && text.length > MOST_SENT) return refused(`At most ${MOST_SENT} signs can be sent from here. Write longer ones in the terminal.`);
  return done(desk, { kind: 'put', terminal: address, text, send });
}

type AboutTheList = Extract<Deed, { kind: 'dismiss' | 'look' | 'move' | 'note' | 'rename' }>;
/** Its program hears nothing of these. */
const isAboutTheList = (deed: Deed): deed is AboutTheList => ['dismiss', 'look', 'move', 'note', 'rename'].includes(deed.kind);

function arrange(desk: Desk, terminal: Terminal, deed: AboutTheList, now: number): Outcome {
  switch (deed.kind) {
    case 'rename': return rename(desk, terminal, deed.name, now);
    case 'note': return done(change(desk, terminal.address, { note: asNote(deed.note) }));
    case 'dismiss': return dismiss(desk, terminal);
    case 'look': return look(desk, terminal);
    case 'move': return move(desk, terminal, deed.before);
  }
}

function obeyFor(desk: Desk, terminal: Terminal, { by, deed }: { readonly by: Author; readonly deed: Exclude<Deed, AboutTheList | { kind: 'bring-back' | 'forget-folder' | 'open' | 'seen-folders' }> }, now: Now): Outcome {
  switch (deed.kind) {
    case 'close': return done({ ...desk, terminals: desk.terminals.filter((other) => other !== terminal) }, { kind: 'stop', terminal: terminal.address });
    case 'let-go': return letGo(desk, terminal, now.now);
    case 'add-folder': return addFolder(desk, terminal, deed.folder);
    case 'drop-folder': return dropFolder(desk, terminal, deed.folder);
    case 'restart': return restart(desk, by, terminal, { fresh: deed.fresh, now: now.now });
    case 'type': return type(desk, terminal, deed.text);
    case 'put': return put(desk, terminal, deed);
  }
}

/** A command and the desk before it: the desk after it and what has to be done, or why not. */
export function obey(desk: Desk, { by, deed }: Command, now: Now): Outcome {
  if (deed.kind === 'open') return open(desk, by, deed, now);
  if (deed.kind === 'forget-folder') return done({ ...desk, visited: withoutVisited(desk, deed.folder) });
  if (deed.kind === 'bring-back') return bringBack(desk, deed.terminal);
  const left = findLeaving(desk, deed.terminal);
  if (left !== undefined && deed.kind === 'close') return done({ ...desk, leaving: withoutLeaving(desk, left) }, { kind: 'stop', terminal: deed.terminal });
  const terminal = find(desk, deed.terminal);
  if (terminal === undefined) return refused(NOT_HERE);
  if (deed.kind === 'seen-folders') return done(terminal.places === undefined ? desk : change(desk, deed.terminal, { places: withSeen(terminal.places) }));
  return isAboutTheList(deed) ? arrange(desk, terminal, deed, now.now) : obeyFor(desk, terminal, { by, deed }, now);
}
