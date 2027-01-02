import { comeTo } from '../board/by-agents';
import { byCommand } from '../board/by-command';
import { withCards, withTouched, withoutOffer } from '../board/cards';
import { addWorkflow, changeWorkflow, takeWorkflowOff } from '../board/change';
import { callDone, dropDone, openAgain, withoutThoseBack } from '../board/done';
import { goOn, withItsCard, withRevived } from '../board/go-on';
import { withHeirs } from '../board/heirs';
import { letOn, place, putBack, takeOff, waitFor } from '../board/move';
import { withFollowing } from '../board/parts';
import { undo, withClosings } from '../board/steps';
import { beginTask, putDown, taskWith, withItsTask } from '../board/tasks';
import { withTrails } from '../board/trail';
import { withWent, withoutWishes } from '../board/went';
import type { Author, Command, Deed } from '../command/command';
import { wayTo } from '../files/paths';
import { type Address, sameAddress } from '../terminal/address';
import { NO_PLACES, withAdded, withDropped, withSeen } from '../terminal/places';
import { reasonShown } from '../terminal/reason';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change, find } from './desk';
import { closeWanted, end } from './ending';
import { finishedIn } from './finished';
import { groupOf, movedTo } from './groups';
import { NOTHING_SAID, withUnderstood } from './learn';
import { answer, withGone, withoutOwed, withoutWaiting } from './owed';
import { LEAVES_AFTER_MS, findLeaving, withLeaving, withoutLeaving } from './leaving';
import { apart, withoutOldQuestions } from './links';
import { letWrite, read, write } from './messages';
import { withNote } from './left-behind';
import { asNote, nameFor } from './names';
import { NOT_FROM_THERE, bringBack, mayStart, open } from './open';
import { NOT_HERE, type Now, type Outcome, done, refused } from './outcome';
import { comingFrom } from './started-with';
import { NOTHING_RUNS, isAboutWords, obeyWords, withoutWords } from './to-send';
import { withPart } from './took-part';
import { withoutTurn } from './turns';
import { withoutVisited } from './visited';

export type { Effect, Outcome } from './outcome';

/** Each of them is looked at whenever the agent has done something. */
const MOST_ADDED = 20;
const namesBeside = (desk: Desk, terminal: Terminal): readonly string[] => desk.terminals.filter((other) => other !== terminal).map(({ name }) => name);

/** Also the name it has already is a word of the person now: whoever has made it up may not take it away any more. */
function rename(desk: Desk, terminal: Terminal, wanted: string, now: number): Outcome {
  const { address, folder, conversation } = terminal;
  const name = wanted.trim();
  if (name === '') return refused('A name cannot be empty.');
  return done(change(desk, address, { name: nameFor(name, folder, namesBeside(desk, terminal)), written: { name, at: now, conversation: conversation?.id ?? null, isKnown: false } }));
}

/** Whoever notes something has a use for it. To take a note away is to be done with that. */
function note(desk: Desk, terminal: Terminal, words: string | null): Outcome {
  const after = withNote(desk, terminal, words);
  return done(words === null ? after : change(after, terminal.address, withPart(terminal)));
}

/** One after the other, so that each knows who stood below it. */
function letGo(desk: Desk, all: readonly Terminal[], { now, by }: { readonly now: number; readonly by: Author }): Outcome {
  const [first] = all;
  if (first === undefined) return done(desk);
  const press = { since: now, ...(all.length === 1 ? {} : { together: first.address.number }), ...(by.kind === 'person' ? {} : { byItself: true }) };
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

/** In a fresh conversation nobody has said a word, so it is not called anything yet. One that has never got its first words is still the one that was opened for them. */
function anew(desk: Desk, terminal: Terminal): Partial<Terminal> {
  const { firstWords = null, expects = null, folder, written } = terminal;
  return { ...comingFrom(terminal), conversation: null, ...NOTHING_SAID, restedSince: null, ...(written ? {} : { name: nameFor('', folder, namesBeside(desk, terminal)) }), ...(firstWords === null ? apart(terminal) : { expects }), ...withoutWords(terminal) };
}

/** Whoever starts it again has a use for it, so it does not close by itself any more. */
function restart(desk: Desk, by: Author, terminal: Terminal, { fresh, byItself = false, now }: { readonly fresh: boolean; readonly byItself?: boolean | undefined; readonly now: number }): Outcome {
  const { address, state, closes = null, ended } = terminal;
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  if (state.kind !== 'stopped') return refused('It is running already.');
  const again = { state: { kind: 'starting' }, since: now, ...(closes === null ? {} : { closes: null }), ...withoutTurn(terminal), ...(ended ? { ended: null } : {}), ...(byItself ? {} : withPart(terminal)) } as const;
  return done(change(fresh ? withoutWishes(withoutWaiting(desk, address.number), address.number) : desk, address, { ...again, ...(fresh ? anew(desk, terminal) : {}) }), { kind: 'start', terminal: address });
}

/** Only what stands in the list: below the own word of the agent nobody sees what they would take away. */
function dismiss(desk: Desk, terminal: Terminal): Outcome {
  const kind = reasonShown(terminal)?.kind ?? 'unseen';
  return done(kind === 'unseen' ? desk : change(desk, terminal.address, { reason: null }));
}

function type(desk: Desk, terminal: Terminal, text: string): Outcome {
  if (terminal.state.kind === 'stopped') return refused(NOTHING_RUNS);
  return done(desk, { kind: 'type', terminal: terminal.address, text });
}

type AboutTheList = Extract<Deed, { kind: 'dismiss' | 'drop-owed' | 'let-write' | 'move' | 'note' | 'rename' }>;
/** Its program hears nothing of these. */
const isAboutTheList = (deed: Deed): deed is AboutTheList => ['dismiss', 'drop-owed', 'let-write', 'move', 'note', 'rename'].includes(deed.kind);
/** Only the agent in that terminal can want these. */
type OfAnAgent = Extract<Deed, { kind: 'answer' | 'at-stage' | 'end' | 'read' | 'write' }>;
const isOfAnAgent = (deed: Deed): deed is OfAnAgent => ['answer', 'at-stage', 'end', 'read', 'write'].includes(deed.kind);

type AboutACard = Extract<Deed, { kind: 'by-command' | 'drop-offer' | 'go-on' | 'let-on' | 'place' | 'put-back' | 'take-off' | 'wait-for' }>;
const isAboutACard = (deed: Deed): deed is AboutACard => ['by-command', 'drop-offer', 'go-on', 'let-on', 'place', 'put-back', 'take-off', 'wait-for'].includes(deed.kind);
type AboutWhatIsDone = Extract<Deed, { kind: 'drop-done' | 'is-done' | 'open-again' }>;
const isAboutWhatIsDone = (deed: Deed): deed is AboutWhatIsDone => ['drop-done', 'is-done', 'open-again'].includes(deed.kind);
type AboutTheBoard = Extract<Deed, { kind: 'add-workflow' | 'change-workflow' | 'put-down' | 'take-workflow-off' | 'undo' }>;
const isAboutTheBoard = (deed: Deed): deed is AboutTheBoard => ['add-workflow', 'change-workflow', 'put-down', 'take-workflow-off', 'undo'].includes(deed.kind);

function obeyOnCard(desk: Desk, by: Author, deed: AboutACard, now: Now): Outcome {
  switch (deed.kind) {
    case 'place': return place(desk, deed, now.now);
    case 'wait-for': return waitFor(desk, deed, now.now);
    case 'let-on': return letOn(desk, deed, now.now);
    case 'put-back': return putBack(desk, deed.terminal);
    case 'by-command': return byCommand(desk, deed, now.now);
    case 'drop-offer': return done(withUnderstood(withoutOffer(desk, deed.terminal.number), deed.terminal));
    case 'go-on': { const task = taskWith(desk, deed.terminal); return task === undefined ? goOn(desk, by, deed, now) : beginTask(desk, by, task, now); }
    case 'take-off': return takeOff(desk, deed.terminal);
  }
}

function obeyOnWhatIsDone(desk: Desk, by: Author, deed: AboutWhatIsDone, now: Now): Outcome {
  switch (deed.kind) {
    case 'is-done': return callDone(desk, deed.terminal, now.now);
    case 'open-again': return openAgain(desk, by, deed, now);
    case 'drop-done': return dropDone(desk, deed.terminal);
  }
}

function obeyOnBoard(desk: Desk, by: Author, deed: AboutTheBoard, now: Now): Outcome {
  switch (deed.kind) {
    case 'add-workflow': return addWorkflow(desk, by, deed.text);
    case 'take-workflow-off': return takeWorkflowOff(desk, by, deed.workflow);
    case 'change-workflow': return changeWorkflow(desk, by, deed, now.now);
    case 'put-down': return putDown(desk, by, deed, now);
    case 'undo': return undo(desk);
  }
}

function arrange(desk: Desk, terminal: Terminal, deed: AboutTheList, now: number): Outcome {
  switch (deed.kind) {
    case 'rename': return rename(desk, terminal, deed.name, now);
    case 'note': return note(desk, terminal, asNote(deed.note));
    case 'dismiss': return dismiss(desk, terminal);
    case 'drop-owed': return done(withoutOwed(desk, terminal, deed.from));
    case 'let-write': return letWrite(desk, terminal, deed);
    case 'move': return move(desk, terminal, deed.before);
  }
}

function obeyFor(desk: Desk, terminal: Terminal, { by, deed }: { readonly by: Author; readonly deed: Exclude<Deed, AboutACard | AboutTheBoard | AboutTheList | AboutWhatIsDone | OfAnAgent | { kind: 'bring-back' | 'forget-folder' | 'open' | 'seen-folders' }> }, now: Now): Outcome {
  if (isAboutWords(deed)) return obeyWords(desk, terminal, deed);
  switch (deed.kind) {
    case 'close': return done(withoutWaiting({ ...desk, terminals: desk.terminals.filter((other) => other !== terminal) }, terminal.address.number), { kind: 'stop', terminal: terminal.address });
    case 'let-go': return letGo(desk, [terminal], { now: now.now, by });
    case 'close-wanted': return closeWanted(desk, terminal, now.now);
    case 'close-finished': return letGo(desk, finishedIn(desk.terminals, terminal), { now: now.now, by });
    case 'add-folder': return addFolder(desk, terminal, deed.folder);
    case 'drop-folder': return dropFolder(desk, terminal, deed.folder);
    case 'restart': return restart(desk, by, terminal, { fresh: deed.fresh, byItself: deed.byItself, now: now.now });
    case 'type': return type(desk, terminal, deed.text);
  }
}

const NOT_FOR_AN_AGENT = 'An agent can open a terminal, answer the one who has opened its own, write to that one and to those it has opened, close those, and say at which stage it is. Everything else is for the person.';

/** Only in its own name. */
function obeyAnAgent(desk: Desk, by: Address, deed: Deed, now: number): Outcome {
  if (!isOfAnAgent(deed) || !sameAddress(by, deed.terminal)) return refused(NOT_FOR_AN_AGENT);
  const terminal = find(desk, by);
  if (terminal === undefined) return refused(NOT_HERE);
  switch (deed.kind) {
    case 'answer': return answer(desk, terminal, deed.answer);
    case 'at-stage': return comeTo(desk, terminal, deed, now);
    case 'end': return end(desk, terminal, deed);
    case 'write': return write(desk, terminal, deed, now);
    case 'read': return read(desk, terminal);
  }
}

function obeyThePerson(desk: Desk, { by, deed }: { readonly by: Author; readonly deed: Exclude<Deed, AboutACard | AboutTheBoard | AboutWhatIsDone | OfAnAgent | { kind: 'open' }> }, now: Now): Outcome {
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
  if (deed.kind === 'open') return withItsCard(desk, withItsTask(desk, open(desk, by, deed, now), deed.card, now.now), now.now);
  if (by.kind === 'agent' || isOfAnAgent(deed)) return by.kind === 'agent' ? obeyAnAgent(desk, by.terminal, deed, now.now) : refused(NOT_FOR_AN_AGENT);
  if (isAboutACard(deed)) return obeyOnCard(desk, by, deed, now);
  if (isAboutWhatIsDone(deed)) return obeyOnWhatIsDone(desk, by, deed, now);
  return isAboutTheBoard(deed) ? obeyOnBoard(desk, by, deed, now) : obeyThePerson(desk, { by, deed }, now);
}

/** A command and the desk before it: the desk after it and what has to be done, or why not. */
export function obey(desk: Desk, command: Command, now: Now): Outcome {
  const outcome = obeyOne(desk, command, now);
  if (outcome.kind === 'refused') return outcome;
  const there = withCards(desk, withHeirs(desk, withoutOldQuestions(withGone(desk, outcome.desk))), now.now);
  const after = withTouched(desk, withTrails(desk, withFollowing(withRevived(desk, there)), now.now), now.now);
  return { ...outcome, desk: withoutThoseBack(withWent(desk, withClosings(desk, after, command))) };
}
