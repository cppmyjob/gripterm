import path from 'node:path';
import { type Address, type ClosedCard, type Desk, boardOf } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import { type KeptCard, cardAgain, cardAsKept, isCard } from './kept-board';
import { readKept, writeWhole } from './whole-file';

const VERSION = 1;
const { record, text, whole, listOf, orMissing } = shape;

/** A piece of work that nobody has begun yet, and the own words of the person for its agent. Left out when that is to hear what its stage has for it. */
interface KeptTask extends KeptCard {
  readonly words?: string | undefined;
}
interface Kept {
  readonly version: number;
  readonly tasks: readonly KeptTask[];
}
const hasWords = record<Pick<KeptTask, 'words'>>({ words: orMissing(text) });
const isTask = (value: unknown): value is KeptTask => isCard(value) && hasWords(value);
const isList = record<Kept>({ version: whole, tasks: listOf(isTask) });
const isKept = (value: unknown): value is Kept => isList(value) && value.version === VERSION;

const asKept = (card: ClosedCard): KeptTask => ({ ...cardAsKept(card), ...(card.later?.words === undefined ? {} : { words: card.later.words }) });
function again({ words, ...card }: KeptTask, at: (number: number) => Address): ClosedCard {
  return { ...cardAgain(card, at), later: words === undefined ? {} : { words } };
}

/** What the person has put on the board for later. Nobody else has it, so it has a file of its own, which a program that does not know it leaves alone. */
export class TasksFile {
  private readonly _file: string;
  /** What it says, as far as that is known; null when there is no file. */
  private _last: string | null = null;

  constructor(folder: string) {
    this._file = path.join(folder, 'tasks.json');
  }

  /** The desk with all of them on its board. `putAside` is where a file that could not be read lies now; null when there was none. */
  public addTo(desk: Desk, now: number): { readonly desk: Desk; readonly putAside: string | null } {
    const { kept, putAside } = readKept(this._file, isKept, now);
    if (kept !== null) this._last = '';
    const tasks = (kept?.tasks ?? []).map((one) => again(one, (number) => ({ machine: desk.machine.id, number })));
    if (tasks.length === 0) return { desk, putAside };
    const board = boardOf(desk);
    const isThere = ({ address }: ClosedCard): boolean => [...desk.terminals, ...board.closed].some((one) => one.address.number === address.number);
    // None of them gets a number that somebody else has by now, and nobody gets one of theirs.
    const nextNumber = Math.max(desk.nextNumber, ...tasks.map(({ address }) => address.number + 1));
    return { desk: { ...desk, nextNumber, board: { ...board, closed: [...board.closed, ...tasks.filter((one) => !isThere(one))] } }, putAside };
  }

  public write(desk: Desk): void {
    const tasks = boardOf(desk).closed.filter(({ later }) => later !== undefined).map(asKept);
    const next = `${JSON.stringify({ version: VERSION, tasks }, null, 2)}\n`;
    // Whoever has none gets no file either.
    if (next === this._last || (tasks.length === 0 && this._last === null)) return;
    writeWhole(this._file, next);
    this._last = next;
  }
}
