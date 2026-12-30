import type { Author, Deed } from '../command/command';
import { asWords } from '../command/first-words';
import type { Address } from '../terminal/address';
import type { Terminal } from '../terminal/terminal';
import { type Desk, find, holderOf } from './desk';
import { backIn, withUnder } from './groups';
import { type Leaving, findLeaving, withoutLeaving } from './leaving';
import { nameFor } from './names';
import { NOT_HERE, type Now, type Outcome, done, refused } from './outcome';
import { withVisited } from './visited';

type Opening = Extract<Deed, { kind: 'open' }>;

/** From anywhere else only what a file on this disk describes may be started. There are no such files yet. */
export const mayStart = (by: Author): boolean => by.kind === 'person' && by.at === 'here';
export const NOT_FROM_THERE = 'Only a person at this computer can start this.';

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

/** To where it stood. Meanwhile somebody else may have got its name. */
function withBack(desk: Desk, left: Leaving): Desk {
  const { terminal, below } = left;
  const back = { ...terminal, name: nameFor(terminal.name, terminal.folder, desk.terminals.map(({ name }) => name)) };
  return { ...desk, terminals: backIn(desk.terminals, back, below), leaving: withoutLeaving(desk, left) };
}

/** With all those who were closed by the same press. The last one first: it knows who stood below it. */
export function bringBack(desk: Desk, wanted: Address): Outcome {
  const left = findLeaving(desk, wanted);
  const all = (desk.leaving ?? []).filter((one) => one === left || (one.together !== undefined && one.together === left?.together)).toReversed();
  const opened = all.at(-1)?.terminal.address;
  if (opened === undefined) return refused(NOT_HERE);
  return { kind: 'done', desk: all.reduce(withBack, desk), effects: all.map(({ terminal }) => ({ kind: 'stay', terminal: terminal.address })), opened };
}

/** Whoever goes on with a conversation that is there already is led to it. What they wanted to say first is not lost on the way: they hear where it belongs. */
function leadTo(desk: Desk, there: Terminal, words: string): Outcome {
  if (words !== '') return refused(`This conversation is open already, in "${there.name}". Write your words there.`);
  return find(desk, there.address) === undefined ? bringBack(desk, there.address) : { ...done(desk), opened: there.address };
}

/** The list with this one in it: below the one it belongs to, as long as that is there, or at the end. */
function withNew({ terminals }: Desk, terminal: Terminal, under: Terminal | undefined): readonly Terminal[] {
  return under === undefined ? [...terminals, terminal] : withUnder(terminals, under, { ...terminal, origin: { by: 'person' } });
}

export function open(desk: Desk, by: Author, deed: Opening, { now, agents }: Now): Outcome {
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  if (!agents.includes(deed.agent)) return refused(`This program does not know the agent "${deed.agent}".`);
  const first = asWords(deed.words ?? '');
  if ('refused' in first) return refused(first.refused);
  const there = deed.conversation === undefined ? undefined : holderOf(desk, deed.agent, deed.conversation.id);
  if (there !== undefined) return leadTo(desk, there, first.words);
  const terminal = newTerminal(desk, { ...deed, ...first }, now);
  const terminals = withNew(desk, terminal, deed.under === undefined ? undefined : find(desk, deed.under));
  return { kind: 'done', desk: { ...desk, nextNumber: desk.nextNumber + 1, terminals, visited: withVisited(desk, deed.folder, now) }, effects: [{ kind: 'start', terminal: terminal.address }], opened: terminal.address };
}
