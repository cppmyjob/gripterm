import { canBeTold } from '../agent/works';
import { findSpot } from '../board/board';
import { boardOf } from '../board/cards';
import { partOf } from '../board/stages';
import { notForAnAgent } from '../command/begun-by-an-agent';
import type { Author, Deed } from '../command/command';
import { asExpected } from '../command/expected';
import { asWords } from '../command/first-words';
import type { Address } from '../terminal/address';
import type { Origin, Terminal } from '../terminal/terminal';
import { type Desk, change, find, holderOf } from './desk';
import { backIn, withUnder } from './groups';
import { type Leaving, everybody, findLeaving, withoutLeaving } from './leaving';
import { openerOf, withAnAgent } from './links';
import { asName, nameFor } from './names';
import { NOT_HERE, type Now, type Outcome, done, refused } from './outcome';
import { MOST_IN_ALL, noRoom } from './room';
import { chosenAt } from './started-with';
import { withPart } from './took-part';
import { withVisited } from './visited';

type Opening = Extract<Deed, { kind: 'open' }>;
/** Of more signs than that nobody sees anything in the list. */
const MOST_OF_A_NAME = 1000;

/** From anywhere else only what a file on this disk describes may be started. There are no such files yet. */
export const mayStart = (by: Author): boolean => by.kind === 'person' && by.at === 'here';
export const NOT_FROM_THERE = 'Only a person at this computer can start this.';

/** Where there is none nobody has said a word yet. */
const begunWith = (id: string | null): Pick<Terminal, 'conversation' | 'isSilent'> => (id === null ? { conversation: null, isSilent: true } : { conversation: { id } });

function newTerminal({ machine, nextNumber }: Desk, { name, agent, folder, conversation, works, words = '' }: Opening, { taken, now }: { readonly taken: readonly Terminal[]; readonly now: number }): Terminal {
  const written = name.trim();
  const id = conversation?.id ?? null;
  return {
    address: { machine: machine.id, number: nextNumber },
    name: nameFor(written || (conversation?.called ?? ''), folder, taken.map((other) => other.name)),
    agent,
    folder,
    state: { kind: 'starting' },
    since: now,
    ...begunWith(id),
    ...(written === '' ? {} : { written: { name: written, at: now, conversation: id, isKnown: false } }),
    ...(words === '' ? {} : { firstWords: words }),
    ...chosenAt(works, now),
  };
}

/** To where it stood. Meanwhile somebody else may have got its name. The person wants it, so it does not close by itself any more. */
function withBack(desk: Desk, left: Leaving): Desk {
  const { terminal, below } = left;
  const back = { ...terminal, name: nameFor(terminal.name, terminal.folder, desk.terminals.map(({ name }) => name)), ...((terminal.closes ?? null) === null ? {} : { closes: null }), ...withPart(terminal) };
  return { ...desk, terminals: backIn(desk.terminals, back, below), leaving: withoutLeaving(desk, left) };
}

/** With all those who were closed by the same press. The last one first: it knows who stood below it. */
export function bringBack(desk: Desk, wanted: Address): Outcome {
  const left = findLeaving(desk, wanted);
  const all = (desk.leaving ?? []).filter((one) => one === left || (one.together !== undefined && one.together === left?.together)).toReversed();
  const opened = all.at(-1)?.terminal.address;
  if (opened === undefined) return refused(NOT_HERE);
  if (left?.isOver === true) return refused('It was at work and was stopped, so it cannot be brought back. Its conversation is among those of "New terminal".');
  return { kind: 'done', desk: all.reduce(withBack, desk), effects: all.map(({ terminal }) => ({ kind: 'stay', terminal: terminal.address })), opened };
}

/** Whoever goes on with a conversation that is there already is led to it. What they wanted to say first is not lost on the way: they hear where it belongs. */
export function leadTo(desk: Desk, there: Terminal, words: string): Outcome {
  if (words !== '') return refused(`This conversation is open already, in "${there.name}". Write your words there.`);
  return find(desk, there.address) === undefined ? bringBack(desk, there.address) : { ...done(desk), opened: there.address };
}

/** The desk with this one in it, at the end of the list or below another one, and its program to start. */
export function start(desk: Desk, terminal: Terminal, under?: { readonly above: Terminal; readonly origin: Origin }): Outcome {
  const { address, folder, since } = terminal;
  const terminals = under === undefined ? [...desk.terminals, terminal] : withUnder(desk.terminals, under.above, { ...terminal, origin: under.origin });
  return { kind: 'done', desk: { ...desk, nextNumber: desk.nextNumber + 1, terminals, visited: withVisited(desk, folder, since) }, effects: [{ kind: 'start', terminal: address }], opened: address };
}

/** What an agent wants to open, or why it may not. It has made up everything it says, so it is held to more than a person. */
function askedFor(desk: Desk, { name, agent, words = '', answers = [] }: Opening, { guarded = {} }: Now): { readonly name: string; readonly words: string; readonly expected: readonly string[] } | { readonly refused: string } {
  const [called, first, waits] = [asWords(name.slice(0, MOST_OF_A_NAME)), asWords(words), asExpected(answers)];
  if ('refused' in called) return called;
  if (asName(called.words) === '') return { refused: 'Give the terminal a name: one line of at most 60 signs.' };
  if ('refused' in first) return first;
  if ('refused' in waits) return waits;
  const why = noRoom(desk) ?? notForAnAgent(first.words, guarded[agent]);
  return why === null ? { name: asName(called.words), ...first, ...waits } : { refused: why };
}

/** Whoever was opened by an agent opens none itself, as long as that one is there: only the first of them does. Null when it may. */
function whyNoneFrom(desk: Desk, terminal: Terminal): string | null {
  const opener = openerOf(everybody(desk), terminal);
  if (opener === undefined) return null;
  const { number } = opener.address;
  const isThere = withAnAgent(desk.terminals, number) !== undefined;
  return `Another agent has opened this terminal, so none is opened from here. ${isThere ? `Ask that one in t${number} for it: call send_message.` : `Nobody is in t${number} any more to ask for it. Tell the person.`}`;
}

function openForAnAgent(desk: Desk, by: Address, deed: Opening, around: Now): Outcome {
  const above = find(desk, by);
  if (above === undefined) return refused(NOT_HERE);
  const whyNone = whyNoneFrom(desk, above);
  if (whyNone !== null) return refused(whyNone);
  const { opens = 0 } = above;
  if (opens >= MOST_IN_ALL) return refused(`Agents have opened ${MOST_IN_ALL} terminals here one after the other without a word of the person. Do not try again. Tell them.`);
  const asked = askedFor(desk, deed, around);
  if ('refused' in asked) return refused(asked.refused);
  const taken = [...desk.terminals, ...(desk.leaving ?? []).map(({ terminal }) => terminal)];
  const terminal = newTerminal(desk, { ...deed, ...asked, conversation: undefined }, { taken, now: around.now });
  const after = change(desk, by, { opens: opens + 1 });
  return start(after, { ...terminal, ...partOf(desk, above, deed.at, asked.words), hadPerson: false, ...(asked.expected.length === 0 ? {} : { answers: asked.expected, expects: asked.expected }), ...(deed.closes === true ? { closes: 'done' as const } : {}) }, { above: find(after, by) ?? above, origin: { by: 'agent', number: by.number, name: above.name } });
}

/** Where its card stands from the first moment, or its line when it is to stand below another one. Nowhere when nobody has said that. An agent that begins with nothing is offered the words of its stage, as with a card that somebody puts there. */
function beginsAt(desk: Desk, { at, under }: Opening, words: string): Pick<Terminal, 'stands'> | { readonly refused: string } {
  if (at === undefined) return {};
  const found = findSpot(boardOf(desk).lanes, at);
  if (found === null) return { refused: 'This stage is not there any more.' };
  if (under !== undefined) return { stands: { at: found.at, leads: true, isSaid: true } };
  return { stands: { at: found.at, ...(words === '' && found.stage.say !== '' ? { offers: true } : {}) } };
}

function openForThePerson(desk: Desk, deed: Opening, { now }: Now): Outcome {
  const first = asWords(deed.words ?? '');
  if ('refused' in first) return refused(first.refused);
  const there = deed.conversation === undefined ? undefined : holderOf(desk, deed.agent, deed.conversation.id);
  if (there !== undefined) return leadTo(desk, there, first.words);
  const begins = beginsAt(desk, deed, first.words);
  if ('refused' in begins) return refused(begins.refused);
  const above = deed.under === undefined ? undefined : find(desk, deed.under);
  return start(desk, { ...newTerminal(desk, { ...deed, ...first }, { taken: desk.terminals, now }), ...begins }, above === undefined ? undefined : { above, origin: { by: 'person' } });
}

export function open(desk: Desk, by: Author, deed: Opening, now: Now): Outcome {
  if (by.kind !== 'agent' && !mayStart(by)) return refused(NOT_FROM_THERE);
  if (!now.agents.includes(deed.agent)) return refused(`This program does not know the agent "${deed.agent}".`);
  if (deed.works !== undefined && !canBeTold(deed.works)) return refused('This is no name of a model or an effort.');
  return by.kind === 'agent' ? openForAnAgent(desk, by.terminal, deed, now) : openForThePerson(desk, deed, now);
}
