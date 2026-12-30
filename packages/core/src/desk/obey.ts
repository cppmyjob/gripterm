import type { Author, Command, Deed } from '../command/command';
import { wayTo } from '../files/paths';
import { type Address, sameAddress } from '../terminal/address';
import { NO_PLACES, withAdded, withDropped, withSeen } from '../terminal/places';
import { reasonShown } from '../terminal/reason';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change, find } from './desk';
import { finishedIn } from './finished';
import { groupOf, movedTo } from './groups';
import { NOTHING_SAID } from './learn';
import { answer, withGone, withoutOwed, withoutWaiting } from './owed';
import { LEAVES_AFTER_MS, findLeaving, withLeaving, withoutLeaving } from './leaving';
import { asNote, nameFor } from './names';
import { NOT_FROM_THERE, bringBack, mayStart, open } from './open';
import { NOT_HERE, type Now, type Outcome, done, refused } from './outcome';
import { withoutTurn } from './turns';
import { withoutVisited } from './visited';

export type { Effect, Outcome } from './outcome';

/** Each of them is looked at whenever the agent has done something. */
const MOST_ADDED = 20;
/** One line of a person. An agent takes a longer one for something that was pasted, and shows only that. */
const MOST_SENT = 500;
const NOTHING_RUNS = 'Nothing is running here. Start it again first.';
/** Whatever is put into the line of one that asks may be taken for the answer. */
const TAKES_NOTHING: Readonly<Partial<Record<TerminalState['kind'], string>>> = {
  stopped: NOTHING_RUNS,
  starting: 'The agent is only starting. Wait a moment.',
  waiting: 'The agent asks something. Answer it in its terminal first.',
  unclear: 'Nobody can say what the agent is doing now. Have a look at its terminal.',
};
const namesBeside = (desk: Desk, terminal: Terminal): readonly string[] => desk.terminals.filter((other) => other !== terminal).map(({ name }) => name);

/** Also the name it has already is a word of the person now: whoever has made it up may not take it away any more. */
function rename(desk: Desk, terminal: Terminal, wanted: string, now: number): Outcome {
  const { address, folder, conversation } = terminal;
  const name = wanted.trim();
  if (name === '') return refused('A name cannot be empty.');
  return done(change(desk, address, { name: nameFor(name, folder, namesBeside(desk, terminal)), written: { name, at: now, conversation: conversation?.id ?? null, isKnown: false } }));
}

/** One after the other, so that each knows who stood below it. */
function letGo(desk: Desk, all: readonly Terminal[], now: number): Outcome {
  const [first] = all;
  if (first === undefined) return done(desk);
  const press = { since: now, ...(all.length === 1 ? {} : { together: first.address.number }) };
  const after = all.reduce<Desk>((before, terminal) => ({ ...before, terminals: before.terminals.filter((other) => other !== terminal), leaving: withLeaving(before, terminal, press) }), desk);
  return done(after, ...all.map(({ address }) => ({ kind: 'close-later', terminal: address, afterMs: LEAVES_AFTER_MS }) as const));
}

/** The place is named by the neighbour and not by a number: while the person was dragging, somebody else may have come or gone. */
function move(desk: Desk, terminal: Terminal, before: Address | null): Outcome {
  if (before !== null && find(desk, before) === undefined) return refused(NOT_HERE);
  const terminals = movedTo(desk.terminals, terminal, before);
  return terminals === null ? refused(`It belongs to "${groupOf(desk.terminals, terminal)[0]?.name ?? ''}" and stays below it.`) : done({ ...desk, terminals });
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
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  if (terminal.state.kind !== 'stopped') return refused('It is running already.');
  // In a fresh conversation nobody has said a word, so it is not called anything yet.
  const anew = { conversation: null, ...NOTHING_SAID, restedSince: null, ...(terminal.written ? {} : { name: nameFor('', terminal.folder, namesBeside(desk, terminal)) }), ...((terminal.firstWords ?? null) === null ? {} : { expects: terminal.expects ?? null }) };
  const before = fresh ? withoutWaiting(desk, terminal.address.number) : desk;
  return done(change(before, terminal.address, { state: { kind: 'starting' }, since: now, ...withoutTurn(terminal), ...(fresh ? anew : {}) }), { kind: 'start', terminal: terminal.address });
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

type AboutTheList = Extract<Deed, { kind: 'dismiss' | 'drop-owed' | 'look' | 'move' | 'note' | 'rename' }>;
/** Its program hears nothing of these. */
const isAboutTheList = (deed: Deed): deed is AboutTheList => ['dismiss', 'drop-owed', 'look', 'move', 'note', 'rename'].includes(deed.kind);

function arrange(desk: Desk, terminal: Terminal, deed: AboutTheList, now: number): Outcome {
  switch (deed.kind) {
    case 'rename': return rename(desk, terminal, deed.name, now);
    case 'note': return done(change(desk, terminal.address, { note: asNote(deed.note) }));
    case 'dismiss': return dismiss(desk, terminal);
    case 'drop-owed': return done(withoutOwed(desk, terminal, deed.from));
    case 'look': return look(desk, terminal);
    case 'move': return move(desk, terminal, deed.before);
  }
}

function obeyFor(desk: Desk, terminal: Terminal, { by, deed }: { readonly by: Author; readonly deed: Exclude<Deed, AboutTheList | { kind: 'answer' | 'bring-back' | 'forget-folder' | 'open' | 'seen-folders' }> }, now: Now): Outcome {
  switch (deed.kind) {
    case 'close': return done(withoutWaiting({ ...desk, terminals: desk.terminals.filter((other) => other !== terminal) }, terminal.address.number), { kind: 'stop', terminal: terminal.address });
    case 'let-go': return letGo(desk, [terminal], now.now);
    case 'close-finished': return letGo(desk, finishedIn(desk.terminals, terminal), now.now);
    case 'add-folder': return addFolder(desk, terminal, deed.folder);
    case 'drop-folder': return dropFolder(desk, terminal, deed.folder);
    case 'restart': return restart(desk, by, terminal, { fresh: deed.fresh, now: now.now });
    case 'type': return type(desk, terminal, deed.text);
    case 'put': return put(desk, terminal, deed);
  }
}

const NOT_FOR_AN_AGENT = 'An agent can open a terminal, and answer the one who has opened its own. Everything else is for the person.';

/** Only in its own terminal, and only this one thing. */
function obeyAnAgent(desk: Desk, by: Address, deed: Deed): Outcome {
  if (deed.kind !== 'answer' || !sameAddress(by, deed.terminal)) return refused(NOT_FOR_AN_AGENT);
  const terminal = find(desk, by);
  return terminal === undefined ? refused(NOT_HERE) : answer(desk, terminal, deed.answer);
}

function obeyThePerson(desk: Desk, { by, deed }: { readonly by: Author; readonly deed: Exclude<Deed, { kind: 'answer' | 'open' }> }, now: Now): Outcome {
  if (deed.kind === 'forget-folder') return done({ ...desk, visited: withoutVisited(desk, deed.folder) });
  if (deed.kind === 'bring-back') return bringBack(desk, deed.terminal);
  const left = findLeaving(desk, deed.terminal);
  if (left !== undefined && deed.kind === 'close') return done(withoutWaiting({ ...desk, leaving: withoutLeaving(desk, left) }, deed.terminal.number), { kind: 'stop', terminal: deed.terminal });
  const terminal = find(desk, deed.terminal);
  if (terminal === undefined) return refused(NOT_HERE);
  if (deed.kind === 'seen-folders') return done(terminal.places === undefined ? desk : change(desk, deed.terminal, { places: withSeen(terminal.places) }));
  return isAboutTheList(deed) ? arrange(desk, terminal, deed, now.now) : obeyFor(desk, terminal, { by, deed }, now);
}

function obeyOne(desk: Desk, { by, deed }: Command, now: Now): Outcome {
  if (deed.kind === 'open') return open(desk, by, deed, now);
  if (by.kind === 'agent' || deed.kind === 'answer') return by.kind === 'agent' ? obeyAnAgent(desk, by.terminal, deed) : refused(NOT_FOR_AN_AGENT);
  return obeyThePerson(desk, { by, deed }, now);
}

/** A command and the desk before it: the desk after it and what has to be done, or why not. */
export function obey(desk: Desk, command: Command, now: Now): Outcome {
  const outcome = obeyOne(desk, command, now);
  return outcome.kind === 'refused' ? outcome : { ...outcome, desk: withGone(desk, outcome.desk) };
}
